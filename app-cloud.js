import {cloudConfig} from './cloud-config.js';
import {makeCloudClient} from './cloud-client.js';
import {ProgressSync,accountKey} from './cloud-sync.js';
import {validate} from './model.js';

export class CloudApp {
 constructor(hooks){
  Object.assign(this,hooks);this.configured=Boolean(cloudConfig.url&&cloudConfig.publishableKey);
  this.sync=null;this.client=null;this.timer=null;this.busy=false;this.authGeneration=0;
 }
 guest(){try{const raw=this.storage.getItem('vapefree');return raw?validate(JSON.parse(raw)):null}catch{return null}}
 async start(){
  if(!this.configured)return;
  try{
   const {client,remote}=await makeCloudClient(cloudConfig);this.client=client;
   this.sync=new ProgressSync({storage:this.storage,remote,onChange:()=>this.onState(),onDocument:document=>this.setDocument(document)});
   // La devolución no es async: evita bloquear el lock interno de Supabase Auth.
   client.auth.onAuthStateChange((event,session)=>{
    if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))setTimeout(()=>this.sessionChanged(session),0);
   });
   window.addEventListener('online',()=>this.retry());
   window.addEventListener('focus',()=>this.retry());
   document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')this.retry()});
   window.addEventListener('pagehide',()=>clearTimeout(this.timer));
   if(new URLSearchParams(location.search).has('error')){
    this.notify('No se pudo completar el acceso. Puedes seguir sin cuenta o intentarlo de nuevo.');
    history.replaceState(null,'',location.pathname+location.hash);
   }
   this.onState();
  }catch{this.notify('La cuenta no está disponible ahora. Tu progreso local sigue disponible.')}
 }
 async sessionChanged(session){
  if(!this.sync)return;
  const id=session?.user?.id;
  if(!id&&new URLSearchParams(location.search).has('code')){
   history.replaceState(null,'',location.pathname+location.hash);
   this.notify('El acceso no se completó. Vuelve a intentarlo en este mismo navegador.');
  }
  if(id===this.sync.user?.id)return;
  ++this.authGeneration;clearTimeout(this.timer);
  if(this.sync.user){this.sync.disconnect();this.setDocument(this.guest())}
  if(id){await this.sync.connect(session.user);if(new URLSearchParams(location.search).has('code'))history.replaceState(null,'',location.pathname+location.hash)}
  this.onState();
 }
 schedule(){clearTimeout(this.timer);if(this.sync?.workspace)this.timer=setTimeout(()=>this.sync.flush(),700)}
 async retry(){if(!this.busy&&!document.querySelector('form:focus-within')&&!document.querySelector('[role=dialog]')&&this.sync?.user)await this.sync.refresh()}
 export(document,label='progreso'){
  if(!document)return this.notify('No hay progreso en esta versión para descargar.');
  const url=URL.createObjectURL(new Blob([JSON.stringify(document,null,2)],{type:'application/json'}));
  const link=window.document.createElement('a');link.href=url;link.download=`vapefree-${label}-${new Date().toISOString().slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async action(name){
  if(this.busy)return;
  if(name==='export-local')return this.export(this.getDocument(),'dispositivo');
  if(name==='export-cloud')return this.export(this.sync?.snapshot?.document,'nube');
  this.busy=true;this.onState();
  try{
   if(name==='login'){
    if(!this.client)throw Error('La conexión de la cuenta todavía no está disponible. Inténtalo de nuevo.');
    const response=await fetch(cloudConfig.url+'/auth/v1/settings',{headers:{apikey:cloudConfig.publishableKey},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('El acceso no está disponible ahora. Tu progreso local sigue guardado.');
    const settings=await response.json();
    if(!settings.external?.google)throw Error('El acceso con Google aún está pendiente de activación. Puedes seguir usando VapeFree sin cuenta.');
    // Guarda el progreso de invitado antes de navegar a Google.
    if(!this.sync?.workspace&&this.getDocument())this.storage.setItem('vapefree',JSON.stringify(this.getDocument()));
    const {error}=await this.client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
    if(error)throw Error('No se pudo iniciar el acceso con Google. Puedes seguir sin cuenta.');
   }
   if(name==='local'){
    if(this.sync.snapshot?.document&&!confirm('¿Sustituir el progreso de tu cuenta por el de este dispositivo? Puedes descargar ambas versiones antes de elegir.'))return;
    await this.sync.useLocal(this.getDocument());this.notify('Tu elección está guardada. '+(this.sync.status==='synced'?'Progreso sincronizado.':'La subida está pendiente; tu copia local se conserva.'));
   }
   if(name==='remote'){
    if(this.getDocument()&&!confirm('¿Continuar con la versión de tu cuenta? El progreso de invitado se conserva por separado; los borradores de cuenta pendientes se guardan como copia recuperable.'))return;
    await this.sync.useCloud();
   }
   if(name==='sync')await this.sync.refresh();
   if(name==='logout'){
    const user=this.sync.user;const dirty=this.sync.workspace?.dirty;
    if(dirty&&!confirm('Hay cambios sin subir. Se conservará una copia local para el próximo acceso a esta cuenta. ¿Cerrar sesión igualmente?'))return;
    const {error}=await this.client.auth.signOut({scope:'local'});
    if(error)throw Error('No se pudo cerrar la sesión. Inténtalo cuando vuelva la conexión.');
    if(!dirty){this.storage.removeItem(accountKey(user.id));this.storage.removeItem(`vapefree-recovery:${user.id}`);this.storage.removeItem(`vapefree-recovery-cloud:${user.id}`)}
    this.sync.disconnect();this.setDocument(this.guest());this.notify('Has vuelto al modo sin cuenta.');
   }
   if(name==='delete'){
    if(!confirm('¿Borrar tu progreso de la nube y la copia activa de esta cuenta? No se borra el progreso de invitado ni tu cuenta de acceso. Exporta un respaldo si quieres conservarlo.'))return;
    this.sync.save(null);this.setDocument(null);await this.sync.flush();
    this.notify(this.sync.status==='synced'?'Progreso de la nube borrado.':'El borrado está pendiente. Reconecta y resuelve cualquier conflicto para completarlo.');
   }
  }catch(error){this.notify(error.message||'No se pudo completar la acción. Tu progreso local se conserva.')}
  finally{this.busy=false;this.onState()}
 }
}
