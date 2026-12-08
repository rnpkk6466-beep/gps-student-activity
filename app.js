const $ = id => document.getElementById(id);
const state = { activities: [], student: null, gps: null, stream: null, photoData: null, adminToken: null, adminData: null };
const adminModal = () => bootstrap.Modal.getOrCreateInstance($('adminModal'));
const activityModal = () => bootstrap.Modal.getOrCreateInstance($('activityModal'));

function showLoading(on) { $('loadingOverlay').classList.toggle('d-none', !on); }
function notify(icon, title, text='') { return Swal.fire({icon,title,text,confirmButtonColor:'#2367a5'}); }

async function api(action, payload = {}) {
  const apiUrl = window.APP_CONFIG?.API_URL;

  if (!apiUrl) {
    throw new Error("ไม่พบ API_URL กรุณาตรวจสอบ config.js");
  }

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },
      body: JSON.stringify({
        ...payload,
        action: action
      }),
      cache: "no-store"
    });

    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status}: ${responseText.slice(0, 300)}`
      );
    }

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(
        "API ส่งข้อมูลกลับมาไม่ใช่ JSON กรุณาตรวจสอบ Cloudflare Worker"
      );
    }

    if (result.success !== true) {
      throw new Error(
        result.error?.message ||
        result.message ||
        "ระบบ API แจ้งข้อผิดพลาด"
      );
    }

    return result.data;

  } catch (error) {
    console.error("GPS Activity API Error:", error);

    throw new Error(
      error.message === "Failed to fetch"
        ? "ไม่สามารถเชื่อมต่อ API ได้ กรุณาตรวจสอบ Cloudflare Worker และ CORS"
        : error.message
    );
  }
}

function setGpsStatus(type, title, detail) {
  const el=$('gpsStatus'); el.className='gps-status '+(type||'');
  el.innerHTML=`<span class="status-dot"></span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></div>`;
}
function escapeHtml(v) { return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
async function init() {
  try {
    const [cfg, activities] = await Promise.all([api('publicConfig'),api('listActivities')]);
    $('schoolTitle').innerHTML=escapeHtml(cfg.schoolName).replace(/\n/g,'<br>');
    state.activities=activities;
    $('activitySelect').innerHTML='<option value="">-- เลือกกิจกรรม --</option>'+activities.map(a=>`<option value="${escapeHtml(a.activityId)}">${escapeHtml(a.activityName)}${a.startTime?' ('+escapeHtml(a.startTime)+')':''}</option>`).join('');
    if(!activities.length) $('activitySelect').innerHTML='<option value="">ยังไม่มีกิจกรรมที่เปิดรับในวันนี้</option>';
  } catch(e) { notify('error','เชื่อมต่อระบบไม่สำเร็จ',e.message); }
}
async function lookupStudent() {
  const id=$('studentId').value.trim();
  if(!id) return notify('warning','กรุณากรอกรหัสนักเรียน');
  showLoading(true);
  try {
    state.student=await api('lookupStudent',{studentId:id});
    $('studentInfo').classList.remove('d-none');
    $('studentInfo').innerHTML=`<strong>✓ ${escapeHtml(state.student.fullName)}</strong><div class="small mt-1">รหัส ${escapeHtml(state.student.studentId)} · ชั้น ${escapeHtml(state.student.className)}</div>`;
    updateRegisterButton();
  } catch(e) { state.student=null; $('studentInfo').classList.add('d-none'); notify('error','ตรวจสอบไม่สำเร็จ',e.message); }
  finally { showLoading(false); }
}
function checkGps() {
  if(!navigator.geolocation) return notify('error','อุปกรณ์ไม่รองรับ GPS','กรุณาใช้อุปกรณ์หรือเบราว์เซอร์ที่รองรับ Location');
  setGpsStatus('', 'กำลังค้นหาตำแหน่ง GPS...','กรุณารอสักครู่และอนุญาตการเข้าถึงตำแหน่ง');
  navigator.geolocation.getCurrentPosition(pos=>{
    state.gps={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy};
    setGpsStatus('good','อ่านตำแหน่งสำเร็จ',`Accuracy ±${Math.round(pos.coords.accuracy)} เมตร`);
    updateRegisterButton();
  },err=>{
    state.gps=null;
    const msg={1:'ยังไม่ได้อนุญาต Location กรุณาเปิดสิทธิ์ตำแหน่งในเบราว์เซอร์',2:'ไม่สามารถระบุตำแหน่งได้ กรุณาเปิด Location/GPS ของอุปกรณ์',3:'หมดเวลาค้นหาตำแหน่ง กรุณาลองใหม่'}[err.code]||err.message;
    setGpsStatus('bad','ไม่สามารถอ่าน GPS ได้',msg); notify('warning','ต้องเปิดใช้งาน GPS',msg);
    updateRegisterButton();
  },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
}
async function startCamera() {
  if(!navigator.mediaDevices?.getUserMedia) return notify('error','ไม่สามารถเปิดกล้องได้','ต้องเปิดเว็บผ่าน HTTPS และใช้เบราว์เซอร์ที่รองรับ');
  stopCamera();
  try {
    state.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false});
    $('cameraVideo').srcObject=state.stream; $('cameraVideo').classList.remove('d-none');
    $('cameraPlaceholder').classList.add('d-none'); $('photoPreview').classList.add('d-none');
    $('cameraGuide').style.display='block'; $('captureBtn').disabled=false; $('retakeBtn').disabled=true;
  } catch(e) { notify('error','เปิดกล้องไม่สำเร็จ',e.name==='NotAllowedError'?'กรุณาอนุญาต Camera ในเบราว์เซอร์':e.message); }
}
function stopCamera() { if(state.stream){state.stream.getTracks().forEach(t=>t.stop());state.stream=null;} }
function capturePhoto() {
  const video=$('cameraVideo'), canvas=$('photoCanvas');
  if(!video.videoWidth) return notify('warning','กล้องยังไม่พร้อม','กรุณารอสักครู่แล้วลองใหม่');
  const maxW=1280, scale=Math.min(1,maxW/video.videoWidth);
  canvas.width=Math.round(video.videoWidth*scale); canvas.height=Math.round(video.videoHeight*scale);
  canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
  state.photoData=canvas.toDataURL('image/jpeg',0.82);
  $('photoPreview').src=state.photoData; $('photoPreview').classList.remove('d-none');
  $('cameraVideo').classList.add('d-none'); $('cameraGuide').style.display='none';
  $('captureBtn').disabled=true; $('retakeBtn').disabled=false; stopCamera(); updateRegisterButton();
}
function updateRegisterButton() {
  $('registerBtn').disabled=!(state.student && state.gps && state.photoData && $('activitySelect').value);
}
async function register() {
  if(!state.student) return notify('warning','กรุณาตรวจสอบรหัสนักเรียนก่อน');
  if(!state.gps) return notify('warning','กรุณาตรวจสอบ GPS ก่อน');
  if(!state.photoData) return notify('warning','กรุณาถ่ายภาพใบหน้าก่อน');
  const activityId=$('activitySelect').value;
  if(!activityId) return notify('warning','กรุณาเลือกกิจกรรม');
  const selected=state.activities.find(a=>a.activityId===activityId);
  const result=await Swal.fire({icon:'question',title:'ยืนยันการลงทะเบียน?',html:`กิจกรรม <b>${escapeHtml(selected?.activityName)}</b><br>รหัสนักเรียน <b>${escapeHtml(state.student.studentId)}</b><br><small>ภาพถ่ายจะถูกจัดเก็บเป็นหลักฐาน</small>`,showCancelButton:true,confirmButtonText:'ยืนยันลงทะเบียน',cancelButtonText:'ตรวจสอบอีกครั้ง',confirmButtonColor:'#198754'});
  if(!result.isConfirmed) return;
  showLoading(true);
  try {
    const data=await api('registerAttendance',{
      studentId:state.student.studentId,activityId,
      latitude:state.gps.latitude,longitude:state.gps.longitude,accuracy:state.gps.accuracy,
      photoData:state.photoData,userAgent:navigator.userAgent
    });
    $('successPanel').classList.remove('d-none');
    $('successDetail').textContent=`${data.studentName} · ${data.className} · ${data.activityName} · ${data.registeredAt}`;
    await notify('success','ลงทะเบียนสำเร็จ','ระบบบันทึกข้อมูลและภาพถ่ายเรียบร้อยแล้ว');
    $('registerBtn').disabled=true;
  } catch(e) { notify('error','ลงทะเบียนไม่สำเร็จ',e.message); }
  finally { showLoading(false); }
}
async function openAdmin() {
  $('adminPin').value=''; $('adminLoginBox').classList.remove('d-none'); $('adminDashboard').classList.add('d-none'); adminModal().show();
}
async function adminLogin() {
  showLoading(true);
  try {
    const data=await api('adminLogin',{pin:$('adminPin').value});
    state.adminToken=data.token;
    $('adminLoginBox').classList.add('d-none'); $('adminDashboard').classList.remove('d-none');
    await loadAdmin();
  } catch(e) { notify('error','เข้าสู่ระบบไม่สำเร็จ',e.message); }
  finally { showLoading(false); }
}
async function loadAdmin() {
  const d=await api('adminDashboard',{token:state.adminToken}); state.adminData=d;
  const stats=[['นักเรียนทั้งหมด',d.totalStudents],['กิจกรรมทั้งหมด',d.totalActivities],['ลงทะเบียนวันนี้',d.todayAttendance],['รายการลงทะเบียน',d.totalAttendance]];
  $('statsCards').innerHTML=stats.map(s=>`<div class="col-6 col-md-3"><div class="stat-card"><small>${s[0]}</small><strong>${s[1]}</strong></div></div>`).join('');
  $('activitiesTable').innerHTML=d.activities.map(a=>`<tr><td>${escapeHtml(a.activityName)}</td><td>${escapeHtml(a.activityDate)}</td><td>${escapeHtml(a.radiusMeters)} m</td><td><span class="activity-status ${a.isActive?'':'off'}">${a.isActive?'เปิด':'ปิด'}</span></td><td><button class="btn btn-sm btn-outline-primary" onclick="editActivity('${escapeHtml(a.activityId)}')">แก้ไข</button></td></tr>`).join('')||'<tr><td colspan="5" class="text-center text-muted">ยังไม่มีกิจกรรม</td></tr>';
  $('attendanceTable').innerHTML=d.recent.map(a=>`<tr><td>${escapeHtml(a.registeredAt)}</td><td>${escapeHtml(a.studentId)}</td><td>${escapeHtml(a.fullName)}</td><td>${escapeHtml(a.className)}</td><td>${escapeHtml(a.activityName)}</td><td>${escapeHtml(a.distance)} m</td><td>${a.photoUrl?`<a href="${escapeHtml(a.photoUrl)}" target="_blank" rel="noopener">เปิดภาพ</a>`:'-'}</td></tr>`).join('')||'<tr><td colspan="7" class="text-center text-muted">ยังไม่มีข้อมูล</td></tr>';
}
window.editActivity = function(id) {
  const a=state.adminData.activities.find(x=>x.activityId===id); if(!a)return;
  $('editActivityId').value=a.activityId;$('editActivityName').value=a.activityName;$('editActivityDate').value=a.activityDate;
  $('editStart').value=a.startTime;$('editEnd').value=a.endTime;$('editLat').value=a.latitude;$('editLng').value=a.longitude;
  $('editRadius').value=a.radiusMeters;$('editAccuracy').value=a.accuracyMaxMeters;$('editDescription').value=a.description;$('editActive').checked=a.isActive;
  activityModal().show();
};
function newActivity() {
  ['editActivityId','editActivityName','editActivityDate','editStart','editEnd','editLat','editLng','editDescription'].forEach(id=>$(id).value='');
  $('editRadius').value=100;$('editAccuracy').value=50;$('editActive').checked=false;activityModal().show();
}
async function saveActivity() {
  const activity={
    activityId:$('editActivityId').value,activityName:$('editActivityName').value.trim(),activityDate:$('editActivityDate').value,
    startTime:$('editStart').value,endTime:$('editEnd').value,latitude:$('editLat').value,longitude:$('editLng').value,
    radiusMeters:$('editRadius').value,accuracyMaxMeters:$('editAccuracy').value,description:$('editDescription').value,
    isActive:$('editActive').checked
  };
  showLoading(true);
  try { await api('saveActivity',{token:state.adminToken,activity});activityModal().hide();await loadAdmin();await init();notify('success','บันทึกกิจกรรมแล้ว'); }
  catch(e){notify('error','บันทึกไม่สำเร็จ',e.message);}
  finally{showLoading(false);}
}
function logoutAdmin(){state.adminToken=null;$('adminDashboard').classList.add('d-none');$('adminLoginBox').classList.remove('d-none');}
$('lookupBtn').addEventListener('click',lookupStudent);
$('studentId').addEventListener('keydown',e=>{if(e.key==='Enter')lookupStudent();});
$('gpsBtn').addEventListener('click',checkGps);
$('startCameraBtn').addEventListener('click',startCamera);
$('captureBtn').addEventListener('click',capturePhoto);
$('retakeBtn').addEventListener('click',startCamera);
$('registerBtn').addEventListener('click',register);
$('activitySelect').addEventListener('change',updateRegisterButton);
$('adminOpenBtn').addEventListener('click',openAdmin);
$('adminLoginBtn').addEventListener('click',adminLogin);
$('adminLogoutBtn').addEventListener('click',logoutAdmin);
$('newActivityBtn').addEventListener('click',newActivity);
$('saveActivityBtn').addEventListener('click',saveActivity);
window.addEventListener('beforeunload',stopCamera);
init();
