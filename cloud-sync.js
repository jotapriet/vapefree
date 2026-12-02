import {validate} from './model.js';

const clone = value => value == null ? null : structuredClone(value);
export const accountKey = id => `vapefree-account:${id}`;

// Los invitados y cada cuenta tienen almacenes distintos. Nunca se sube el
// progreso de un invitado por el simple hecho de iniciar sesión.
export class ProgressSync {
  constructor({storage,remote,onChange=()=>{},onDocument=()=>{}}) {
    Object.assign(this,{storage,remote,onChange,onDocument});
    this.user=null; this.workspace=null; this.snapshot=null;
    this.status='guest'; this.epoch=0; this.change=0; this.running=null;
  }
  emit(){this.onChange(this)}
  persist(){if(this.user&&this.workspace)this.storage.setItem(accountKey(this.user.id),JSON.stringify(this.workspace))}
  async connect(user){
    const epoch=++this.epoch;this.user=user;this.workspace=null;this.snapshot=null;
    this.status='loading';this.emit();
    try{
      const raw=this.storage.getItem(accountKey(user.id));
      if(raw){const w=JSON.parse(raw);if(w.enabled===true&&Number.isInteger(w.revision)&&w.revision>=0&&typeof w.dirty==='boolean'){
        if(w.document!==null)validate(w.document);
        this.workspace=w;this.onDocument(clone(w.document));
      }}
      await this.refresh(epoch);
    }catch{if(epoch===this.epoch){this.status='offline';this.emit()}}
  }
  disconnect(){++this.epoch;this.user=null;this.workspace=null;this.snapshot=null;this.status='guest';this.running=null;this.emit()}
  save(document){
    if(!this.workspace?.enabled)return false;
    if(document!==null)validate(document);
    this.workspace.document=clone(document);this.workspace.dirty=true;this.change++;
    this.persist();if(this.status!=='conflict')this.status='pending';this.emit();return true;
  }
  async refresh(epoch=this.epoch){
    if(!this.user)return;
    if(this.workspace?.dirty)return this.flush();
    const change=this.change;
    try{
      const row=await this.remote.read(this.user.id);
      if(epoch!==this.epoch)return;
      if(row?.document!=null)validate(row.document);
      this.snapshot=clone(row);
      if(this.workspace?.dirty||change!==this.change)return this.flush();
      if(this.workspace){
        this.workspace={enabled:true,document:clone(row?.document),revision:row?.revision||0,dirty:false};
        this.persist();this.onDocument(clone(this.workspace.document));this.status='synced';
      }else this.status='choose';
      this.emit();
    }catch{if(epoch===this.epoch){this.status='offline';this.emit()}}
  }
  async useCloud(){
    if(!this.user||!['choose','conflict'].includes(this.status))return;
    // Guardar una copia recuperable antes de sustituir un borrador de cuenta.
    if(this.workspace?.dirty)this.storage.setItem(`vapefree-recovery:${this.user.id}`,JSON.stringify(this.workspace.document));
    this.workspace={enabled:true,document:clone(this.snapshot?.document),revision:this.snapshot?.revision||0,dirty:false};
    this.change++;this.persist();this.onDocument(clone(this.workspace.document));this.status='synced';this.emit();
  }
  async useLocal(document){
    if(!this.user||!['choose','conflict'].includes(this.status))return;
    if(document!==null)validate(document);
    if(this.snapshot?.document)this.storage.setItem(`vapefree-recovery-cloud:${this.user.id}`,JSON.stringify(this.snapshot.document));
    this.workspace={enabled:true,document:clone(document),revision:this.snapshot?.revision||0,dirty:true};
    this.change++;this.persist();this.status='pending';this.emit();await this.flush();
  }
  flush(){
    if(this.running?.epoch===this.epoch)return this.running.promise;
    const epoch=this.epoch;
    const promise=this.doFlush(epoch).finally(()=>{if(this.running?.epoch===epoch)this.running=null});
    this.running={epoch,promise};return promise;
  }
  async doFlush(epoch){
    if(!this.user||!this.workspace||this.status==='conflict')return;
    while(this.workspace?.dirty&&epoch===this.epoch){
      const change=this.change,w=this.workspace,id=this.user.id;
      this.status='syncing';this.emit();
      try{
        const row=await this.remote.write(id,clone(w.document),w.revision);
        if(epoch!==this.epoch)return;
        this.snapshot=clone(row);this.workspace.revision=row.revision;
        this.workspace.dirty=change!==this.change;this.persist();
      }catch(error){
        if(epoch!==this.epoch)return;
        if(error.code==='CONFLICT'){
          try{this.snapshot=await this.remote.read(id);if(epoch!==this.epoch)return;if(this.snapshot?.document)validate(this.snapshot.document);this.status='conflict'}
          catch{if(epoch!==this.epoch)return;this.status='offline'}
        }else this.status=error.code==='AUTH'?'expired':'offline';
        this.emit();return;
      }
    }
    if(epoch===this.epoch){this.status='synced';this.emit()}
  }
}
