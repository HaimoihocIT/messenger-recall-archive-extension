/* Reads emoji as text. No downloads, asset URLs, page hooks or external data. */
(function(root){
  'use strict';
  const SYMBOL=/[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Regional_Indicator}\u20e3]/u;
  const ONLY=/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0e\ufe0f\u20e3\u{e0020}-\u{e007f}\s0-9#*]+$/u;
  const ALIASES=new Map(Object.entries({
    'like':'👍','thích':'👍','thumbs up':'👍','thumbs up sign':'👍','ngón tay cái hướng lên':'👍',
    'thumbs down':'👎','dislike':'👎','không thích':'👎',
    'heart':'❤️','red heart':'❤️','love':'❤️','trái tim':'❤️','trái tim đỏ':'❤️',
    'face with tears of joy':'😂','tears of joy':'😂','laughing':'😂','haha':'😂','ha ha':'😂','cười ra nước mắt':'😂',
    'smiling face with heart eyes':'😍','smiling face with heart-eyes':'😍','heart eyes':'😍',
    'smiling face':'😊','smile':'😊','smiling face with smiling eyes':'😊',
    'grinning face':'😀','grinning face with smiling eyes':'😁','slightly smiling face':'🙂',
    'winking face':'😉','wink':'😉','sad':'😢','crying face':'😢','loudly crying face':'😭',
    'angry':'😠','angry face':'😠','wow':'😮','face with open mouth':'😮',
    'clapping hands':'👏','folded hands':'🙏','fire':'🔥','lửa':'🔥',
    ':)':'🙂',':-)':'🙂',':(':'🙁',':-(':'🙁',';)':'😉',';-)':'😉',':d':'😃','<3':'❤️'
  }));
  const HARD='[contenteditable="true"],[role="textbox"],textarea,input,script,style,[hidden],[role="menu"],[role="menuitem"],[role="toolbar"],button,[data-message-type="sticker"],[data-testid*="sticker"],[data-sticker-id],[data-testid*="reaction"],[data-reaction],[data-testid*="avatar"],h1,h2,h3,h4,h5,h6';
  const ACTION=/(?:reaction|react(?: to| with)?\b|add (?:a )?reaction|remove (?:your )?reaction|thả (?:biểu |cảm )?xúc|biểu cảm|cảm xúc|trả lời|reply|chuyển tiếp|forward|more actions|tùy chọn|tuỳ chọn|menu|đã thích|liked by|people reacted)/iu;
  const STICKER=/(?:sticker|nhãn dán|avatar|profile(?: picture)?|ảnh đại diện|biểu tượng người gửi)/iu;
  const BLOCK_TAGS=new Set(['DIV','P','SECTION','ARTICLE','LI','BLOCKQUOTE']);
  function tidy(value){return String(value||'').replace(/\r\n?/g,'\n').replace(/[\u200b\u200e\u200f\ufeff]/g,'').replace(/[\t \u00a0]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();}
  function isEmojiText(value){const text=tidy(value);return !!text && text.length<=160 && SYMBOL.test(text) && ONLY.test(text);}
  function blocked(node,boundary){
    const element=node?.nodeType===1?node:node?.parentElement;
    if(!element)return true;
    if(element.closest(HARD))return true;
    const senderNode=element.closest('[data-sender-name]');
    if(senderNode && ((senderNode===element && !senderNode.matches('[role="row"],[data-message-id],[data-mid],[data-messageid]')) || (boundary?.contains(senderNode) && senderNode!==boundary)))return true;
    for(let current=element;current;current=current.parentElement){
      try { const style=current.ownerDocument?.defaultView?.getComputedStyle(current);if(style && (style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'))return true; }catch(_){}
      if(current.getAttribute?.('role')==='button' && ACTION.test(current.getAttribute('aria-label')||current.getAttribute('title')||''))return true;
      if(current===boundary)break;
    }
    return false;
  }
  function rawLabel(node){return tidy(node.getAttribute('alt')||node.getAttribute('aria-label')||node.getAttribute('title')||'').slice(0,120);}
  function explicitEmoji(node){
    const marker=(node.getAttribute('data-testid')||'')+' '+(node.getAttribute('data-emoji')||'')+' '+(node.getAttribute('class')||'')+' '+(node.getAttribute('src')||'');
    return /(?:emoji|emoticon|emote)/iu.test(marker)||node.hasAttribute('data-emoji');
  }
  function emojiText(node){
    if(!node || node.nodeType!==1 || !node.matches('img,[role="img"],[data-emoji]'))return '';
    if(blocked(node,node))return '';
    const label=rawLabel(node);
    if(!label || STICKER.test(label))return '';
    // The label itself carries a glyph; no asset request or name guessing.
    if(isEmojiText(label))return label;
    const stripped=label.replace(/^(?:emoji|emoticon|biểu tượng cảm xúc|biểu tượng)\s*[:：-]?\s*/iu,'').trim();
    if(isEmojiText(stripped))return stripped;
    const bounds=node.getBoundingClientRect?.();
    const width=Number(node.getAttribute('width'))||bounds?.width||0;
    const height=Number(node.getAttribute('height'))||bounds?.height||0;
    const small=width>0 && height>0 && width<=64 && height<=64;
    const explicit=explicitEmoji(node);
    if(!explicit && !small)return '';
    const alias=ALIASES.get(stripped.toLocaleLowerCase('vi'));
    if(alias)return alias;
    return explicit ? '[Emoji: '+stripped.slice(0,80)+']' : '';
  }
  function read(element){
    if(!element || blocked(element,element))return '';
    function visit(node){
      if(node.nodeType===3)return node.nodeValue||'';
      if(node.nodeType!==1 || blocked(node,element))return '';
      const emoji=emojiText(node);
      if(emoji)return emoji;
      if(node.tagName==='IMG'||node.getAttribute('role')==='img')return '';
      if(node.tagName==='BR')return '\n';
      let text='';
      for(const child of node.childNodes)text+=visit(child);
      return node!==element && BLOCK_TAGS.has(node.tagName) && text ? '\n'+text+'\n' : text;
    }
    return tidy(visit(element));
  }
  function extract(row){
    if(!row || blocked(row,row))return [];
    const nodes=[];
    if(row.matches('img,[role="img"],[data-emoji]'))nodes.push(row);
    nodes.push(...row.querySelectorAll('img,[role="img"],[data-emoji]'));
    return nodes.filter(node=>!blocked(node,row) && !nodes.some(other=>other!==node && other.contains(node) && emojiText(other)))
      .map(node=>({node,text:emojiText(node),label:rawLabel(node)})).filter(item=>item.text);
  }
  function standalone(row,bodyElements=[]){
    const bodies=Array.isArray(bodyElements)?bodyElements:[];
    return extract(row).filter(item=>!bodies.some(body=>body===item.node||body.contains(item.node))).map(item=>item.text).join('');
  }
  root.MessengerLocalEmoji=Object.freeze({read,extract,standalone,emojiText,isEmojiText});
})(globalThis);
