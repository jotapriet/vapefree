export function publicConfig(env){
 const url=env.SUPABASE_URL?.trim()||'',key=env.SUPABASE_PUBLISHABLE_KEY?.trim()||'';
 if(!url&&!key)return {url:'',publishableKey:''};
 if(!url||!key)throw Error('Configura SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY juntas.');
 let parsed;try{parsed=new URL(url)}catch{throw Error('SUPABASE_URL no es una URL válida.')}
 if(parsed.protocol!=='https:'||!parsed.hostname.endsWith('.supabase.co')||parsed.username||parsed.password||parsed.search||parsed.hash||!['','/'].includes(parsed.pathname))throw Error('Utiliza la URL HTTPS del proyecto de Supabase.');
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))throw Error('Solo se admite una clave sb_publishable_. Nunca uses secret ni service_role.');
 return {url:parsed.origin,publishableKey:key};
}
