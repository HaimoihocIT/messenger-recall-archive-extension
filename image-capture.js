/* Reads image pixels already present in a chat. Never fetches an arbitrary URL. */
(function(root){
  'use strict';
  const MAX_BYTES=1048576, MAX_EDGE=1280;
  const cache=new WeakMap();
  const totals={ready:0,failed:0};
  const alt=d=>typeof d.alt==='string'?d.alt.slice(0,200):'Ảnh tin nhắn';
  function safeData(value){return typeof value==='string' && value.length<=1400000 && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);}
  function byteSize(value){const data=value.slice(value.indexOf(',')+1);return Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0);}
  function canvasBytes(image){
    const width=image.naturalWidth,height=image.naturalHeight;
    if(!width||!height)throw Error('Ảnh chưa tải xong.');
    if(width*height>80000000)throw Error('Ảnh quá lớn để xử lý an toàn trong tab.');
    const scale=Math.min(1,MAX_EDGE/Math.max(width,height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const context=canvas.getContext('2d');if(!context)throw Error('Không tạo được bản ảnh.');
    context.drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/png');
    if(byteSize(data)>MAX_BYTES) {
      for(const quality of [.85,.65,.45]) {data=canvas.toDataURL('image/jpeg',quality);if(byteSize(data)<=MAX_BYTES)break;}
    }
    canvas.width=1;canvas.height=1;
    if(!safeData(data)||byteSize(data)>MAX_BYTES)throw Error('Bản ảnh vẫn lớn hơn giới hạn 1 MiB.');
    return data;
  }
  async function waitImage(img){
    if(img.complete&&img.naturalWidth)return;
    await new Promise((resolve,reject)=>{
      let timer;
      const clean=()=>{clearTimeout(timer);img.removeEventListener('load',loaded);img.removeEventListener('error',failed)};
      const loaded=()=>{clean();img.naturalWidth?resolve():reject(Error('Ảnh chưa giải mã được.'))};
      const failed=()=>{clean();reject(Error('Ảnh tải lỗi hoặc đã bị thu hồi.'))};
      timer=setTimeout(()=>{clean();reject(Error('Chưa tải xong ảnh trong thời gian chờ.'))},1800);
      img.addEventListener('load',loaded,{once:true});img.addEventListener('error',failed,{once:true});
    });
  }
  async function enrich(descriptor,row,allowed=()=>true){
    const core=root.MessengerLocalCore;
    const raw=typeof descriptor?.url==='string'?descriptor.url:'';
    const valid=core?.domImageSource(raw,row?.ownerDocument?.defaultView?.location?.origin);
    if(!valid)return {error:'Nguồn ảnh chưa được hỗ trợ.',alt:alt(descriptor||{})};
    const img=core.imageElements(row).find(el=>(el.currentSrc||el.src)===raw);
    if(!img)return core.imageUrl(raw)?{url:raw,alt:alt(descriptor)}:{error:'Ảnh không còn trong khung chat để lưu.',alt:alt(descriptor)};
    const previous=cache.get(img);
    if(!allowed())return {error:'Đã tạm dừng lưu ảnh.',alt:alt(descriptor)};
    if(previous?.source===raw && previous.ok)return {dataUrl:previous.dataUrl,alt:alt(descriptor)};
    try {
      await waitImage(img);
      if(!allowed())return {error:'Đã tạm dừng lưu ảnh.',alt:alt(descriptor)};
      if((img.currentSrc||img.src)!==raw)throw Error('Nguồn ảnh đã thay đổi trong lúc chờ tải.');
      // A CDN image can have a tainted canvas. In that case the background
      // fetcher remains the fallback; blob/data images stay inside this tab.
      const dataUrl=canvasBytes(img);
      cache.set(img,{source:raw,ok:true,dataUrl});totals.ready++;
      return {dataUrl,alt:alt(descriptor)};
    }catch(error){
      const cdn=core.imageUrl(raw);
      if(cdn)return {url:cdn,alt:alt(descriptor)};
      totals.failed++;
      return {error:typeof error?.message==='string'?error.message.slice(0,200):'Không đọc được dữ liệu ảnh trong tab.',alt:alt(descriptor)};
    }
  }
  root.MessengerLocalImages=Object.freeze({enrich,metrics:()=>({...totals}),safeData});
})(globalThis);
