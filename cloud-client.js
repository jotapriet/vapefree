export async function makeCloudClient(config){
  if(!config.url||!config.publishableKey)return null;
  const {createClient}=await import('@supabase/supabase-js');
  const client=createClient(config.url,config.publishableKey,{
    auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
    global:{fetch:(url,options={})=>fetch(url,{...options,signal:options.signal||AbortSignal.timeout(15000)})}
  });
  const check=error=>{
    if(!error)return;
    const failure=new Error('No se pudo completar la sincronización.');
    failure.code=error.message?.includes('VF_CONFLICT')?'CONFLICT':(['PGRST301','PGRST302'].includes(error.code)||error.status===401)?'AUTH':'NETWORK';
    throw failure;
  };
  async function request(id,path,options={}){
    // Captura la sesión de la cuenta que inició la operación. Si se cambia de
    // cuenta durante la petición no se puede enviar el documento anterior con
    // el token de la cuenta nueva.
    const {data:{session},error}=await client.auth.getSession();check(error);
    if(!session||session.user.id!==id)throw Object.assign(new Error('Sesión cambiada.'),{code:'AUTH'});
    const response=await fetch(config.url+'/rest/v1/'+path,{
      ...options,signal:AbortSignal.timeout(15000),
      headers:{apikey:config.publishableKey,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'}
    });
    const body=await response.json();
    if(!response.ok)check({...body,status:response.status});
    return body;
  }
  const remote={
    async read(id){const rows=await request(id,'user_progress?select=document,revision,updated_at&user_id=eq.'+encodeURIComponent(id));return rows[0]||null},
    async write(id,document,revision){return request(id,'rpc/save_progress',{method:'POST',body:JSON.stringify({p_document:document,p_expected_revision:revision})})}
  };
  return {client,remote};
}
