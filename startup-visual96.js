(function(){
 var root=document.documentElement,q=new URLSearchParams(location.search),timer;
 var publicRoute=['public','tournament','s','pay','paydesk','paydesk_session','payment_desk','desk'].some(function(k){return q.has(k)});
 var special=publicRoute||['invite','signup','reset','recovery','coolerReturn','joinSwe','test_tournament','code','oauth','provider','coorg_session_id'].some(function(k){return q.has(k)})||location.hash.indexOf('access_token')>=0||location.hash.indexOf('type=recovery')>=0;
 function slow(){
  if(!root.classList.contains('mnLoad'))return;
  var msg=document.getElementById('sweBootMessage'),retry=document.getElementById('sweBootRetry');
  if(msg)msg.textContent='Le chargement prend plus de temps que prévu. Tu peux réessayer.';
  if(retry)retry.hidden=false;
 }
 function begin(){
  if(publicRoute||(timer!==undefined&&root.classList.contains('mnLoad')))return;
  root.classList.add('mnLoad');
  var msg=document.getElementById('sweBootMessage'),retry=document.getElementById('sweBootRetry');
  if(msg)msg.textContent='Chargement de ton espace…';
  if(retry)retry.hidden=true;
  clearTimeout(timer);timer=setTimeout(slow,15000);
 }
 function finish(){clearTimeout(timer);timer=undefined;root.classList.remove('mnLoad')}
 window.SWEBoot={begin:begin,finish:finish};
 if(publicRoute)finish();else begin();
 document.addEventListener('DOMContentLoaded',function(){
  var retry=document.getElementById('sweBootRetry');
  if(retry)retry.addEventListener('click',function(){location.reload()});
 });
 try{
  if(q.get('signup')==='1'&&!q.has('code')&&!location.hash&&!q.has('invite')&&!q.has('wrappedPlayer')&&!q.has('coolerReturn')&&!q.has('public')){location.replace('/connexion.html'+location.search);return}
  if(!special&&!localStorage.getItem('sb-fbppesfxkvledwjemwsn-auth-token')&&!sessionStorage.getItem('swe_auth_app_return_v53'))location.replace('/connexion.html'+location.search+location.hash);
 }catch(e){}
})();
