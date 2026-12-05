function labDocument(patient, sb) {
    // Normalize AN because registry payloads may expose it as AN (uppercase).
    patient = patient ? { ...patient, an: patient.an || patient.AN || patient.An || patient.admission_no || patient.admissionNo || '' } : null;
    // Keep the Supabase client outside Alpine's reactive proxy graph.
    // Proxying the client inside nested x-data can recurse through circular internals.
    const client = sb;
    return {
        patient, profile:null, isAdmin:false, loading:true, saving:false, savingResult:false, errorMessage:'', notice:'',
        _patientKey:'',
        syncPatient(p){
            if(!p)return;
            const next={
                ...p,
                id:p.id||p.patient_id||p.patientId||null,
                name:p.name||p.Name||p.patient_name||p.patientName||p.PatientName||'ไม่ระบุชื่อ',
                hn:p.hn||p.HN||p.hn_no||p.hnNo||'',
                an:String(p.an||p.AN||p.An||p.admission_no||p.admissionNo||'').trim(),
                ward:p.ward||p.Ward||p.dept||p.department||''
            };
            const key=[next.id,next.an,next.hn,next.name,next.ward].join('|');
            if(key===this._patientKey)return;
            this._patientKey=key;
            this.patient=next;
            if(this.profile&&next.an)this.load().catch(e=>this.errorMessage=e.message||String(e));
        },
        currentTab:'follow', settings:[], orders:[], followups:[], auditRows:[], auditId:null, editingFollow:null,
        form:{settingId:'',customName:'',sentDate:new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10),source:'ward',sourceDetail:'',notes:'',bottles:1,customDates:[]},
        settingForm:{id:'',test_name:'',days:'3,5'},
        resultForm:{value:'',details:'',receivedDate:new Date().toISOString().slice(0,10)},
        get isHC(){const s=this.settings.find(x=>x.id===this.form.settingId);return !!s&&['Hemoculture','PD culture (ขวด Hemo)','Body fluids culture (ขวด Hemo)'].includes(s.test_name)},
        get selectedSetting(){return this.settings.find(x=>x.id===this.form.settingId)},
        get scheduleText(){const s=this.selectedSetting;return s?(s.followup_days||[]).map(n=>'D'+n+' ('+this.thaiDate(this.addDays(this.form.sentDate,n))+')').join(', ')||'ยังไม่ได้กำหนดรอบติดตาม':'-'},
        get pendingCount(){return this.followups.filter(f=>f.result_status!=='final'&&(f.due_date<=this.today())).length},
        get lateCount(){return this.followups.filter(f=>f.result_status!=='final'&&f.due_date<this.today()).length},
        get finalCount(){return this.followups.filter(f=>f.result_status==='final').length},
        async init(){
            try{
                const {data:{session}}=await client.auth.getSession();
                if(!session)throw new Error('ไม่พบเซสชันเข้าสู่ระบบ กรุณาออกและเข้าสู่ระบบใหม่');
                const {data:p,error:pe}=await client.from('profiles').select('id,full_name,username,role,status').eq('id',session.user.id).single();
                if(pe||!p||p.status!=='active')throw new Error('ไม่สามารถตรวจสอบสิทธิ์ผู้ใช้งานได้');
                this.profile=p;this.isAdmin=p.role==='admin';
                if(this.patient?.an)await this.load();
                window.dispatchEvent(new CustomEvent('lab-count-updated',{detail:{count:this.pendingCount}}));
            }catch(e){this.errorMessage=e.message||String(e)}finally{this.loading=false}
        },
        today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')},
        addDays(date,days){const a=String(date).split('-').map(Number),d=new Date(a[0],a[1]-1,a[2],12);d.setDate(d.getDate()+Number(days));return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')},
        thaiDate(v){if(!v)return '-';const a=String(v).slice(0,10).split('-');return Number(a[2])+'/'+Number(a[1])+'/'+(Number(a[0])+543)},
        thaiDateTime(v){return v?new Date(v).toLocaleString('th-TH'):'-'},
        async load(){
            const [s,o]=await Promise.all([
                client.from('lab_test_settings').select('*').order('sort_order').order('test_name'),
                client.from('lab_specimen_orders').select('*').eq('patient_an',String(this.patient?.an||'')).order('sent_date',{ascending:false}).order('created_at',{ascending:false})
            ]);
            if(s.error)throw s.error;if(o.error)throw o.error;
            this.settings=s.data||[];this.orders=o.data||[];
            const ids=this.orders.map(x=>x.id);
            if(ids.length){const f=await client.from('lab_followups').select('*').in('specimen_order_id',ids).order('due_date');if(f.error)throw f.error;this.followups=f.data||[]}else this.followups=[];
            window.dispatchEvent(new CustomEvent('lab-count-updated',{detail:{count:this.pendingCount}}));
        },
        onTestChange(){this.form.bottles=1;this.form.customDates=[];this.refreshSchedule()},
        refreshSchedule(){},
        orderName(id){const o=this.orders.find(x=>x.id===id);return o?o.test_name:'รายการตรวจ'},
        sourceLabel(o){return (o.source==='community'?'ส่งจาก รพช.':o.source==='other'?'อื่น ๆ':'ส่งบนวอร์ด')+(o.source_detail?' · '+o.source_detail:'')},
        statusLabel(s){return s==='final'?'ผลสมบูรณ์':s==='preliminary'?'ผลเบื้องต้น · ยังติดตาม':'รอผล'},
        isLate(f){return f.result_status!=='final'&&f.due_date<this.today()},
        isDue(f){return f.result_status!=='final'&&f.due_date===this.today()},
        followupClass(f){if(f.result_status==='final')return 'bg-emerald-100 text-emerald-900 border-emerald-300';if(this.isLate(f))return 'bg-rose-100 text-rose-900 border-rose-300';if(this.isDue(f))return 'bg-amber-100 text-amber-900 border-amber-300';return 'bg-white text-slate-700 border-slate-200'},
        followupLabel(f){if(f.result_status==='final')return 'ผลสมบูรณ์';if(this.isLate(f))return 'เกินกำหนด';if(this.isDue(f))return 'ถึงกำหนดวันนี้';return f.result_status==='preliminary'?'ผลเบื้องต้น · ยังติดตาม':'รอติดตาม'},
        async saveOrder(){
            if(this.saving)return;this.saving=true;this.errorMessage='';
            try{
                if(!this.patient?.an)throw new Error('ไม่พบ AN ของผู้ป่วย');
                const custom=this.form.settingId==='custom',s=this.selectedSetting;
                if(!custom&&!s)throw new Error('กรุณาเลือกรายการตรวจ');
                const name=custom?this.form.customName.trim():s.test_name;
                if(!name)throw new Error('กรุณาระบุชื่อรายการตรวจ');
                if(!this.form.sentDate)throw new Error('กรุณาระบุวันที่ส่งตรวจ');
                let dates=custom?this.form.customDates.filter(Boolean):((s.followup_days||[]).map(n=>this.addDays(this.form.sentDate,n)));
                dates=[...new Set(dates)].sort();
                if(dates.length>8||dates.some(d=>d<this.form.sentDate))throw new Error('ตรวจสอบวันติดตาม ต้องไม่ก่อนวันส่งและไม่เกิน 8 รอบ');
                if(custom&&dates.length===0)throw new Error('กรุณากำหนดวันติดตามอย่างน้อย 1 รอบ');
                const isBottleTest=!custom&&['Hemoculture','PD culture (ขวด Hemo)','Body fluids culture (ขวด Hemo)'].includes(s.test_name);
                const bottleCount=isBottleTest?Number(this.form.bottles):1;
                const names=bottleCount===2?[name+' 1',name+' 2']:[name];
                const payload=names.map(n=>{
                    const setting=this.settings.find(x=>x.test_name===n);
                    return {patient_id:this.patient.id||null,patient_an:String(this.patient.an),patient_hn:this.patient.hn||null,patient_name:this.patient.name||null,ward:this.patient.ward||this.patient.dept||null,test_setting_id:custom?null:(setting?.id||s.id),test_name:n,is_custom:custom,sent_date:this.form.sentDate,source:this.form.source,source_detail:this.form.source==='ward'?null:(this.form.sourceDetail||null),notes:this.form.notes||null,followup_due_dates:dates,created_by:this.profile.id,created_by_name:this.profile.full_name||this.profile.username||null};
                });
                const {error}=await client.from('lab_specimen_orders').insert(payload);if(error)throw error;
                this.form={settingId:'',customName:'',sentDate:this.today(),source:'ward',sourceDetail:'',notes:'',bottles:1,customDates:[]};
                await this.load();this.currentTab='follow';this.notice='บันทึกการส่งตรวจเรียบร้อย'+(names.length===2?' (สร้าง H/C 1 และ H/C 2 แล้ว)':'');
            }catch(e){this.errorMessage=e.message||String(e)}finally{this.saving=false}
        },
        editResult(f){this.editingFollow=f;this.resultForm={value:f.result_value||'',details:f.result_details||'',receivedDate:f.received_date||this.today()}},
        async saveResult(){
            if(this.savingResult)return;
            try{
                const f=this.editingFollow;if(!f)throw new Error('ไม่พบรอบติดตาม');
                const value=String(this.resultForm.value||'').trim();
                if(!value)throw new Error('กรุณาบันทึกผลตรวจก่อนยืนยัน');
                const isEdit=!!(f.result_value||f.result_details||f.result_status==='final');
                const action=isEdit?'ยืนยันการแก้ไขผลตรวจ':'ยืนยันการบันทึกผลตรวจ';
                if(!window.confirm(action+' รายการ '+this.orderName(f.specimen_order_id)+' รอบ D'+f.days_after_send+'?\n\nเมื่อยืนยันแล้ว ระบบจะถือว่าผลรอบนี้สมบูรณ์และปิดการแจ้งเตือนของรอบนี้'))return;
                this.savingResult=true;
                const now=new Date().toISOString();
                const {error}=await client.from('lab_followups').update({result_status:'final',result_value:value,result_details:this.resultForm.details.trim()||null,received_date:this.resultForm.receivedDate||null,updated_by:this.profile.id,updated_by_name:this.profile.full_name||this.profile.username||null,updated_at:now,resolved_at:now}).eq('id',f.id);
                if(error)throw error;this.editingFollow=null;await this.load();this.notice=isEdit?'แก้ไขผลตรวจและยืนยันผลสมบูรณ์เรียบร้อย':'ยืนยันบันทึกผลสมบูรณ์เรียบร้อย ปิดการแจ้งเตือนเฉพาะรอบนี้แล้ว';
            }catch(e){this.errorMessage=e.message||String(e)}finally{this.savingResult=false}
        },
        async showAudit(f){
            this.auditId=f.id;const {data,error}=await client.from('lab_result_audit').select('id,action,old_data,new_data,changed_by_name,changed_at').eq('record_id',f.id).order('changed_at',{ascending:false});
            if(error){this.errorMessage=error.message;return}this.auditRows=data||[];
        },
        editSetting(s){this.settingForm={id:s.id,test_name:s.test_name,days:(s.followup_days||[]).join(',')}},
        async saveSetting(){
            try{
                if(!this.isAdmin)throw new Error('เฉพาะผู้ดูแลระบบ');
                const name=this.settingForm.test_name.trim(),raw=this.settingForm.days.trim(),days=raw?raw.split(',').map(x=>Number(x.trim())):[];
                if(!name)throw new Error('กรุณาระบุชื่อรายการตรวจ');
                if(days.length<1||days.length>8||days.some(n=>!Number.isInteger(n)||n<1||n>365)||new Set(days).size!==days.length)throw new Error('กรุณากำหนดวันติดตามอย่างน้อย 1 รอบ เป็นจำนวนเต็ม 1–365 ไม่ซ้ำกัน และไม่เกิน 8 รอบ');
                const data={test_name:name,followup_days:days,updated_at:new Date().toISOString()};
                const r=this.settingForm.id?await client.from('lab_test_settings').update(data).eq('id',this.settingForm.id):await client.from('lab_test_settings').insert({...data,active:true,sort_order:this.settings.length+1});
                if(r.error)throw r.error;this.settingForm={id:'',test_name:'',days:'3,5'};await this.load();this.notice='บันทึกการตั้งค่าแล้ว';
            }catch(e){this.errorMessage=e.message||String(e)}
        },
        async printDocument(){
            const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
            const rounds=[...new Set([3,5,...this.followups.map(f=>Number(f.days_after_send)||0)])].sort((a,b)=>a-b);
            const heads=rounds.map(d=>'<th>วันที่ตามผล D'+d+'</th><th>ผล D'+d+'</th>').join('');
            const rows=this.orders.map(o=>{
                const fs=this.followups.filter(f=>f.specimen_order_id===o.id);
                const cells=rounds.map(d=>{const f=fs.find(x=>Number(x.days_after_send)===d);return '<td>'+(f?esc(this.thaiDate(f.due_date)):'-')+'</td><td>'+(f?esc(f.result_value||this.statusLabel(f.result_status)):'-')+(f?.result_details?'<br>'+esc(f.result_details):'')+'</td>'}).join('');
                return '<tr><td>'+esc(o.test_name)+'</td><td>'+esc(this.thaiDate(o.sent_date))+'</td>'+cells+'</tr>';
            }).join('');
            const w=window.open('','_blank');if(!w){this.errorMessage='เบราว์เซอร์ปิดกั้นหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up';return}
            w.document.write('<!doctype html><html lang="th"><meta charset="utf-8"><title>ตารางการส่งและตามผลตรวจทางห้องปฏิบัติการ</title><style>body{font-family:Sarabun,Tahoma,sans-serif;padding:18px;color:#111}h2{text-align:center;font-size:18px}p{font-size:13px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #333;padding:6px;text-align:center;vertical-align:top}th{background:#eee}@page{size:A4 landscape;margin:12mm}</style><h2>ตารางการส่งและตามผลตรวจทางห้องปฏิบัติการ</h2><p>ชื่อผู้ป่วย '+esc(this.patient?.name)+' · HN '+esc(this.patient?.hn)+' · AN '+esc(this.patient?.an)+'</p><table><thead><tr><th>รายการ</th><th>วันที่ส่ง</th>'+heads+'</tr></thead><tbody>'+rows+'</tbody></table><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></html>');w.document.close();
        }
    };
}