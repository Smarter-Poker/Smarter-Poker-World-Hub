import { sizes } from './promotion.mjs';

async function picture(source) {
  const img = new Image();
  img.src = source;
  await img.decode();
  return img;
}

function inscription(ctx, value, x, y, width, fontSize, color, weight = 800) {
  if (!value) return;
  let size = fontSize;
  do {
    ctx.font = [weight,size+'px','Arial,sans-serif'].join(' ');
    if (ctx.measureText(value).width <= width) break;
    size -= 2;
  } while (size >= 30);
  ctx.fillStyle = color;
  ctx.fillText(value,x,y,width);
}

function heading(ctx, name, y, width) {
  const words = name.split(' ');
  let lines = [name];
  if (name.length > 16) {
    const split = words.length > 1 ? words.slice(1).map((_,i) => words.slice(0,i+1).join(' ').length)
      .sort((a,b) => Math.abs(a-name.length/2) - Math.abs(b-name.length/2))[0] :
      Array.from(name).slice(0,Math.ceil(Array.from(name).length/2)).join('').length;
    lines = [name.slice(0,split),name.slice(split).trimStart()];
  }
  lines.forEach((line,i) => inscription(ctx,line,540,y + (i-(lines.length-1)/2)*84,width,82,'#FFFFFF',900));
}

// Keep campaign art local. The only bitmap inputs are bundled artwork and a
// QR encoded from the canonical URL. No profile image fetch, EXIF or third party.
export async function promotionArt(profile, type, theme) {
  const canvas = document.createElement('canvas');
  [canvas.width,canvas.height] = sizes[type];
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Drawing Unavailable');
  const {width,height} = canvas;
  const h = height * 1080 / width;
  ctx.scale(width/1080,width/1080);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ice = theme === 'Ice' ? '#CDEFFF' : '#89CDFF';
  const shine = theme === 'Ice' ? '#225584' : '#084AA9';
  const rim = ctx.createLinearGradient(0,0,0,h);
  for (const [offset,color] of [[0,'#FFFFFF'],[0.12,'#7495B6'],[0.31,'#132846'],[0.59,'#BEE4FF'],[0.85,'#2352A1'],[1,'#77BBFF']]) rim.addColorStop(offset,color);
  const halo = ctx.createRadialGradient(540,h*.24,0,540,h*.32,780);
  halo.addColorStop(0,shine); halo.addColorStop(.61,'#061A33'); halo.addColorStop(1,'#020811');
  if (type === 'Badge') {
    // A transparent circular club mark for printing, without a permanent
    // date, QR, membership reference or sponsor entitlement.
    ctx.beginPath(); ctx.arc(540,540,520,0,Math.PI*2);
    ctx.fillStyle = halo; ctx.fill(); ctx.strokeStyle = rim; ctx.lineWidth = 24; ctx.stroke();
    ctx.beginPath(); ctx.arc(540,540,481,0,Math.PI*2);
    ctx.strokeStyle = ice; ctx.lineWidth = 3; ctx.stroke();
    inscription(ctx,'HOME GAME',540,213,550,52,ice);
    const initials = profile.name.split(' ').map(word => Array.from(word)[0]).slice(0,3).join('').toUpperCase();
    inscription(ctx,initials,540,429,770,250,rim,900);
    heading(ctx,profile.name,669,785);
    inscription(ctx,'Smarter.Poker',540,849,460,43,ice);
  } else {
    const qr = await import('qrcode');
    const [chips,code] = await Promise.all([
      picture('/images/pnm-redesign/nearby-chips.webp'),
      (qr.default || qr).toDataURL(profile.url,{width:640,margin:4,errorCorrectionLevel:'M'}).then(picture),
    ]);
    ctx.fillStyle = halo; ctx.fillRect(0,0,1080,h);
    const top = type === 'Story' ? 190 : 35;
    const story = type === 'Story';
    const square = type === 'Post';
    const artHeight = 450;
    ctx.drawImage(chips,0,top,1080,artHeight);
    const fade = ctx.createLinearGradient(0,top,0,top+artHeight);
    fade.addColorStop(0,'#04132D'); fade.addColorStop(.2,'#04132D00');
    fade.addColorStop(.68,'#04132D00'); fade.addColorStop(1,'#061A33');
    ctx.fillStyle = fade; ctx.fillRect(0,top,1080,artHeight);
    ctx.textAlign = 'left';
    inscription(ctx,'Smarter.Poker',72,top+116,524,68,'#FFFFFF');
    inscription(ctx,'HOME GAMES',75,top+199,500,42,ice);
    ctx.textAlign = 'center';
    const nameY = top + (square ? 386 : 494);
    heading(ctx,profile.name,nameY,935);
    const bottom = h-(story ? 238 : 51);
    const side = square ? 260 : story ? 395 : 327;
    const y = bottom-side;
    ctx.strokeStyle = rim; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(51,y-29,978,side+50,34); ctx.stroke();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(code,83,y,side,side);
    const center = (side+1100)/2;
    const space = 852-side;
    const lines = [profile.area,profile.when,profile.format].filter(Boolean);
    const mid = (nameY+100+y-40)/2;
    const lineHeight = square ? 48 : 61;
    lines.forEach((line,i) => inscription(ctx,line,540,mid+(i-(lines.length-1)/2)*lineHeight,932,square?41:49,i===0?ice:'#FFFFFF'));
    inscription(ctx,'Scan For Game Details',center,y+side*.25,space,52,'#FFFFFF');
    inscription(ctx,'Contact The Host Directly',center,y+side*.55,space,38,ice,600);
    inscription(ctx,'For The Address',center,y+side*.75,space,38,ice,600);
    ctx.lineWidth = 16; ctx.strokeStyle = rim; ctx.strokeRect(8,8,1064,h-16);
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
  if (!blob?.size) throw Error('Image Unavailable');
  return blob;
}
