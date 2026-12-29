const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=s=>"'sha256-"+crypto.createHash('sha256').update(s).digest('base64')+"'";
function build(root){
 const read=p=>fs.readFileSync(path.join(root,p.replace(/^\.\//,'').replace(/^\//,'').split('?')[0]),'utf8');
 const hashes=new Set(),inlineScript=s=>{hashes.add(hash(s));return '<script>'+s+'</script>'};
 function frame(type){
  let html=read('registration-preview-'+type+'.html');
  html=html.replace(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g,(_,p)=>'<style>'+read(p)+'</style>');
  html=html.replace(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g,(_,p)=>{
   let js=read(p);
   // File URL has no query or web origin; only the exported fixture receives a demo identifier.
   if(p.includes('swe-public.js'))js=js.replace("id=params.get('swe')","id='00000000-0000-4000-8000-000000000001'").replace("location.origin);url.searchParams","'https://preview.invalid');url.searchParams");
   return '<script defer>'+js+'</script>';
  });
  // Inline scripts execute in order after markup; no external resources are needed.
  html=html.replace(/<script defer>([\s\S]*?)<\/script>/g,(_,js)=>inlineScript(js));
  html=html.replace("script-src 'self'","script-src "+[...hashes].join(' '));
  return html;
 }
 const frames={tournament:frame('tournament'),simple:frame('simple'),player:frame('player')};
 const bundle='window.SWEPreviewFrames='+JSON.stringify(frames).replace(/</g,'\\u003c')+';';
 const scripts=inlineScript(bundle)+inlineScript(read('registration-preview.js'));
 return read('registration-preview.html')
  .replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+read('registration-preview.css')+'</style>')
  .replace(/\s*<script src="\.\/registration-preview\.js[^>]*><\/script>/,'')
  .replace("script-src 'self'",()=> "script-src "+[...hashes].join(' '))
  .replace("frame-src 'self'","frame-src 'self' about:")
  .replace('</body>',()=>scripts+'</body>');
}
module.exports={build};
if(require.main===module){if(!process.argv[2])throw Error('Output path required');fs.writeFileSync(process.argv[2],build(path.resolve(__dirname,'..')));}
