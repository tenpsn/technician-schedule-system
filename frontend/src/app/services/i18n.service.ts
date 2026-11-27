import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type Lang = 'th' | 'en';

const STORAGE_KEY = 'ui.lang';

const DICT: Record<Lang, Record<string, string>> = {
  th: {
    brand: 'ระบบจัดการงานช่าง', langShort: 'TH', themeBtn: 'สลับโหมดสว่าง/มืด',
    login: 'เข้าสู่ระบบ', logout: 'ออกจากระบบ', username: 'ชื่อผู้ใช้', password: 'รหัสผ่าน',
    showPassword: 'แสดงรหัสผ่าน', hidePassword: 'ซ่อนรหัสผ่าน',
    loginLead: 'ตารางงานบริการเครื่องมือแพทย์ รายเดือน รายสัปดาห์ และรายวัน สำหรับทีมช่างและผู้จัดตารางงาน',
    access: 'สิทธิ์การเข้าถึง', accessAll: 'ผู้ดูแลระบบและหัวหน้าช่างเห็นงานของช่างทุกคน',
    accessOwn: 'ช่างเทคนิคเห็นเฉพาะงานที่ได้รับมอบหมายของตัวเอง',
    searchPh: 'ค้นหา SR / ลูกค้า / ประเภทงาน',
    navSchedule: 'ตารางงาน', navMySchedule: 'ตารางงานของฉัน', navAdd: 'เพิ่มงาน', navJobs: 'งาน',
    navCancelled: 'งานที่ยกเลิก', navHospitals: 'ลูกค้า', navDashboard: 'แดชบอร์ดช่าง',
    team: 'ทีมช่าง', clearFilter: 'ล้างตัวกรอง', queueTitle: 'รออนุมัติและตรวจรับ', pendingApprovalTag: 'รออนุมัติ',
    myPendingTitle: 'งานของฉันที่รออนุมัติและตรวจรับ', sidebarOpen: 'งานค้างและรออนุมัติ',
    viewMonth: 'ปฏิทินเดือน', viewWeek: 'สัปดาห์', viewDay: 'ไทม์ไลน์รายวัน',
    jobsUnit: 'งาน', hoursUnit: 'ชม.', techLoad: 'ชั่วโมงงานเดือนนี้', statQueued: 'รออนุมัติ/ตรวจรับ',
    scopeAll: 'งานของทุกคน', scopeMine: 'งานของฉัน',
    jobDetail: 'รายละเอียดงาน', back: 'กลับ', planning: 'Planning (แผนงาน)', planDate: 'วันที่วางแผน',
    timeLabel: 'เวลา', statusLabel: 'สถานะงาน', customer: 'ลูกค้า', site: 'สถานที่', jobType: 'ประเภทงาน',
    owner: 'ช่างผู้รับผิดชอบ', postpone: 'เลื่อนงาน', cancelJob: 'ยกเลิกงาน', approvePlan: 'อนุมัติแผนงาน',
    updateStatus: 'บันทึกงานจริง', createdBy: 'ผู้สร้างงาน', addJob: 'เพิ่มงานใหม่',
    uploadPhotos: 'อัปโหลดรูป', photosLabel: 'รูปถ่ายหน้างาน', selectPhotos: 'เลือกรูป',
    noPhotosSelected: 'ยังไม่ได้เลือกรูป', uploading: 'กำลังอัปโหลด…', uploaded: 'อัปโหลดแล้ว',
    toastPhotosUploaded: 'อัปโหลดรูปสำเร็จ', toastNeedPhotos: 'กรุณาเลือกรูปอย่างน้อย 1 รูป',
    deletePhotoTitle: 'ลบรูปนี้?', toastPhotoDeleted: 'ลบรูปแล้ว',
    customerInfo: 'ข้อมูลลูกค้า', jobInfo: 'รายละเอียดงาน',
    hospitalName: 'ชื่อลูกค้า/โรงพยาบาล', selectHospital: '-- เลือกโรงพยาบาล --', selectType: '-- เลือกประเภทงาน --',
    sitePh: 'เช่น สูงเนิน โคราช', jobDesc: 'รายละเอียด / อาการที่แจ้ง', jobDescPh: 'ระบุอาการ อุปกรณ์ และสิ่งที่ต้องเตรียม',
    startTime: 'เวลาเริ่ม', endTime: 'เวลาสิ้นสุด', saveJob: 'บันทึกงาน', cancel: 'ยกเลิก',
    cancelReport: 'รายงานงานที่ยกเลิก', month: 'เดือน', year: 'ปี', foundItems: 'พบ', items: 'รายการ',
    colSr: 'SR Number', colHospital: 'ลูกค้า', colType: 'ประเภท', colTech: 'ช่าง', colPlan: 'วันที่วางแผน',
    colBy: 'ผู้ยกเลิก', colAt: 'เวลายกเลิก', colReason: 'เหตุผล',
    hospitalSettings: 'ตั้งค่ารายชื่อโรงพยาบาล', hospitalAddress: 'ที่อยู่', hospitalNamePh: 'เช่น สูงเนิน',
    hospitalAddressPh: 'เช่น 111 ถ.มิตรภาพ ต.ในเมือง อ.เมือง จ.นครราชสีมา', addHospital: 'เพิ่มโรงพยาบาล', searchList: 'ค้นหาในรายการ...', delete: 'ลบ',
    hospitalFacilityCode: 'รหัสสถานพยาบาล', hospitalFacilityCodePh: 'เช่น 12345',
    contractCreatedBy: 'ผู้เพิ่ม',
    contractSettings: 'สัญญา', contractNumber: 'เลขที่สัญญา', contractNumberPh: 'เช่น สญ-2569-001',
    auditHistory: 'ประวัติการแก้ไข', auditColTime: 'เวลา', auditColActor: 'ผู้ทำ', auditColAction: 'การกระทำ',
    auditColItem: 'รายการ', auditColChanges: 'รายละเอียด', auditActionCreate: 'เพิ่ม', auditActionUpdate: 'แก้ไข',
    auditActionDelete: 'ลบ', auditTypeAll: 'ทั้งหมด', auditTypeHospital: 'โรงพยาบาล', auditTypeContract: 'สัญญา',
    auditTypeUser: 'ผู้ใช้งาน', auditActionActivate: 'เปิดใช้งาน', auditActionDeactivate: 'ปิดใช้งาน',
    auditPasswordChanged: 'เปลี่ยนรหัสผ่าน',
    auditSearchPh: 'ค้นหาชื่อรายการหรือผู้ทำ...', auditEmpty: 'ยังไม่มีประวัติการแก้ไข',
    contractStart: 'วันที่เริ่ม', contractEnd: 'วันที่สิ้นสุด', contractMaInterval: 'รอบ MA',
    dateRangeError: 'วันที่สิ้นสุดต้องอยู่หลังวันที่เริ่ม',
    contractMaIntervalPh: 'เช่น 3', contractMaIntervalSuffix: 'เดือน/ครั้ง',
    addContract: 'เพิ่มสัญญา', editContractTitle: 'แก้ไขข้อมูลสัญญา',
    toastContract: 'เพิ่มสัญญาแล้ว', toastContractUpdated: 'บันทึกการแก้ไขแล้ว',
    contractVisits: 'รอบ MA', contractVisitsTitle: 'กำหนดการ MA', contractVisitSeq: 'ครั้งที่',
    contractNoVisits: 'ไม่มีรอบ MA ในช่วงสัญญานี้', toastVisitUpdated: 'บันทึกวันที่แล้ว', close: 'ปิด',
    contractStatus: 'สถานะ', contractStatusActive: 'ใช้งานอยู่', contractStatusExpiring: 'ใกล้หมดอายุ', contractStatusExpired: 'หมดอายุแล้ว',
    maCurrentCycle: 'MA รอบนี้',
    contractAssign: 'มอบหมายงาน', contractSelectTechnician: '-- เลือกช่าง --', contractViewDetail: 'ดูรายละเอียด',
    contractVisitDate: 'วันที่', contractVisitTech: 'ช่างผู้รับผิดชอบ', contractVisitPending: 'รอมอบหมาย',
    toastVisitAssigned: 'มอบหมายงานแล้ว',
    edit: 'แก้ไข', editHospitalTitle: 'แก้ไขข้อมูลโรงพยาบาล', toastHospitalUpdated: 'บันทึกการแก้ไขแล้ว',
    allOf: 'ทั้งหมด', cancelWarn: 'การยกเลิกงานจะไม่สามารถกู้คืนได้ กรุณาระบุเหตุผลให้ชัดเจน',
    cancelReason: 'เหตุผลการยกเลิก', cancelReasonPh: 'เช่น ลูกค้าขอยกเลิก, อุปกรณ์ไม่พร้อม, ติดงานอื่นที่เร่งด่วนกว่า...',
    commonReasons: 'เหตุผลทั่วไป (คลิกเพื่อเลือก):', confirmCancel: 'ยืนยันการยกเลิก',
    newDate: 'วันที่ใหม่', postponeReason: 'เหตุผลที่เลื่อน', postponeReasonPh: 'อธิบายเหตุผลที่ต้องเลื่อน...',
    confirmPostpone: 'ยืนยันการเลื่อน',
    logoutTitle: 'ออกจากระบบ', logoutBody: 'ต้องการออกจากระบบตอนนี้หรือไม่ งานที่กรอกค้างไว้และยังไม่บันทึกจะหายไป',
    logoutConfirm: 'ยืนยันออกจากระบบ', stayIn: 'อยู่ในระบบต่อ',
    roleAdmin: 'ผู้ดูแลระบบ', roleSupervisor: 'หัวหน้าช่าง', roleTechnician: 'ช่างเทคนิค',
    overdueAlert: 'งานค้างเกินกำหนด', overdueDaysSuffix: 'วัน', viewDetail: 'ดูรายละเอียด',
    noOverdueJobs: 'ไม่มีงานเลยกำหนด', noPendingJobs: 'ไม่มีงานรออนุมัติหรือรอตรวจรับ',
    actualDate: 'วันที่ทำงานจริง', actualLocation: 'สถานที่จริง', actualDescription: 'รายละเอียดงานที่ทำได้จริง',
    save: 'บันทึก', rescheduleHistory: 'ประวัติการเลื่อน', reasonWord: 'เหตุผล', byWord: 'โดย',
    cancelledInfo: 'งานนี้ถูกยกเลิกแล้ว', cancelledBy: 'ผู้ยกเลิก', cancelledAt: 'เวลายกเลิก',
    approvalNoteLabel: 'หมายเหตุ',
    approvalHistoryLabel: 'ประวัติการอนุมัติ', jobTimelineLabel: 'ประวัติงาน', approvedWord: 'อนุมัติ', verifyActual: 'ตรวจรับ', verifyingActual: 'กำลังตรวจรับ...', pendingVerify: 'รอตรวจรับ', verifiedBy: 'ตรวจรับโดย', toastActualVerified: 'ตรวจรับบันทึกงานจริงแล้ว', rejectActual: 'ไม่ผ่าน', rejectedBy: 'ไม่ผ่าน โดย', followUpJob: 'งานต่อ', parentJob: 'ต่อจากงาน', rejectTitle: 'ตรวจรับไม่ผ่าน', rejectBody: 'ระบบจะสร้างงานใหม่ที่อนุมัติแล้วให้ช่างคนเดิม โดยใช้เลข SR เดิมเติมลำดับต่อท้าย และงานนี้จะเปลี่ยนเป็นเสร็จสิ้น', followUpDate: 'วันที่นัดงานใหม่', followUpDescription: 'รายละเอียด / อาการที่แจ้ง', rejectConfirm: 'ยืนยันไม่ผ่านและสร้างงานใหม่', toastFollowUpCreated: 'สร้างงานใหม่แล้ว',
    today: 'วันนี้', prev: 'ก่อนหน้า', next: 'ถัดไป', noResults: 'ไม่พบข้อมูล', loading: 'กำลังโหลด...',
    pageFirst: 'หน้าแรก', pagePrev: 'ย้อนกลับ', pageLast: 'หน้าสุดท้าย',
    saving: 'กำลังบันทึก…', saved: 'บันทึกแล้ว', approving: 'กำลังอนุมัติ…', approvedDone: 'อนุมัติแล้ว',
    cancelling: 'กำลังยกเลิก…', cancelledDone: 'ยกเลิกแล้ว', postponing: 'กำลังเลื่อน…', postponedDone: 'เลื่อนแล้ว',
    approveTitle: 'อนุมัติแผนงาน', approveBody: 'เมื่ออนุมัติแล้ว งานจะถูกยืนยันเข้าตารางของช่างและแจ้งเตือนผู้เกี่ยวข้อง',
    reviewEdit: 'แก้ไขก่อน', yesConfirm: 'ตกลง ยืนยัน', confirmStep: 'ตรวจสอบก่อนยืนยัน',
    irreversible: 'การดำเนินการนี้ไม่สามารถย้อนกลับได้', confirmCancelQ: 'ยืนยันการยกเลิกงาน',
    toastLogin: 'เข้าสู่ระบบสำเร็จ', toastSaved: 'บันทึกงานใหม่สำเร็จ', toastApproved: 'อนุมัติแผนงานสำเร็จ',
    invalidCredentials: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
    remainingAttemptsPrefix: 'เหลืออีก', remainingAttemptsSuffix: 'ครั้งก่อนถูกล็อกชั่วคราว',
    loginLockedPrefix: 'พยายามเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณาลองใหม่อีกครั้งใน', loginLockedSuffix: 'นาที',
    accountDeactivated: 'บัญชีนี้ถูกระงับการใช้งาน', signInFailed: 'เข้าสู่ระบบไม่สำเร็จ',
    serverError: 'เกิดข้อผิดพลาดที่เซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง',
    toastCancelled: 'ยกเลิกงานแล้ว', toastPostponed: 'เลื่อนงานสำเร็จ รออนุมัติ', toastStatus: 'อัปเดตสถานะงานแล้ว',
    toastHospital: 'เพิ่มโรงพยาบาลแล้ว', toastDeleted: 'ลบรายการแล้ว', toastFilterCleared: 'ล้างตัวกรองแล้ว',
    toastNeedReason: 'กรุณาระบุเหตุผลก่อนยืนยัน',
    navUsers: 'ตั้งค่าผู้ใช้งาน', userSettings: 'ตั้งค่าผู้ใช้งาน', addUser: 'เพิ่มผู้ใช้งาน',
    role: 'บทบาท', status: 'สถานะ', active: 'ใช้งานอยู่', inactive: 'ปิดใช้งานแล้ว',
    activate: 'เปิดใช้งาน', deactivate: 'ปิดใช้งาน', usernamePh: 'เช่น somchai',
    fullNamePh: 'เช่น สมชาย ใจดี', passwordPh: 'อย่างน้อย 6 ตัวอักษร', optional: '(ไม่บังคับ)',
    colAvatar: 'รูปโปรไฟล์', colUsername: 'ชื่อผู้ใช้', colFullName: 'ชื่อ-สกุล', colRole: 'บทบาท', colStatus: 'สถานะ',
    province: 'จังหวัด', colProvince: 'จังหวัด', selectProvince: 'เลือกจังหวัด', addressLine: 'บ้านเลขที่ หมู่ ถนน', addressLinePh: 'เช่น 111 หมู่ 1 ถนนนิเวสน์รัตน์', district: 'อำเภอ', districtBkk: 'เขต', subdistrict: 'ตำบล', subdistrictBkk: 'แขวง', postalCode: 'รหัสไปรษณีย์', selectDistrict: 'เลือกอำเภอ', selectDistrictBkk: 'เลือกเขต', selectSubdistrict: 'เลือกตำบล', selectSubdistrictBkk: 'เลือกแขวง', typeToSearch: 'พิมพ์เพื่อค้นหา', selectProvinceFirst: 'เลือกจังหวัดก่อน', selectDistrictFirst: 'เลือกอำเภอก่อน',
    region: 'เขต', regionAuto: 'กำหนดอัตโนมัติตามจังหวัด',
    toastUserAdded: 'เพิ่มผู้ใช้งานแล้ว', toastUserUpdated: 'บันทึกการเปลี่ยนแปลงแล้ว',
    cannotDeactivateSelf: 'ไม่สามารถปิดใช้งานบัญชีตัวเองได้', confirmDeactivate: 'ยืนยันปิดใช้งานบัญชีนี้?',
    confirmActivate: 'ยืนยันเปิดใช้งานบัญชีนี้อีกครั้ง?',
    deactivateReason: 'เหตุผลที่ปิดใช้งาน', deactivateReasonPh: 'เช่น ลาออก ย้ายแผนก',
    activateReason: 'เหตุผลที่เปิดใช้งาน', activateReasonPh: 'เช่น กลับมาทำงาน',
    myProfile: 'ข้อมูลของฉัน', email: 'อีเมล', phone: 'เบอร์โทรศัพท์',
    changePassword: 'เปลี่ยนรหัสผ่าน', currentPassword: 'รหัสผ่านปัจจุบัน', newPassword: 'รหัสผ่านใหม่',
    newPasswordPh: 'เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน', toastProfileUpdated: 'บันทึกข้อมูลส่วนตัวแล้ว',
    changeAvatar: 'เปลี่ยนรูปโปรไฟล์', removeAvatar: 'ลบรูป',
    undoAvatar: 'ยกเลิก', avatarPendingHint: 'ยังไม่บันทึก กดบันทึกเพื่อยืนยันรูปใหม่',
    toastAvatarUpdated: 'อัปเดตรูปโปรไฟล์แล้ว', toastAvatarRemoved: 'ลบรูปโปรไฟล์แล้ว',
    notifications: 'การแจ้งเตือน', markAllRead: 'อ่านทั้งหมด', noNotifications: 'ไม่มีการแจ้งเตือน',
    // ข้อความแจ้งเตือนตาม code จาก backend ดูฟังก์ชัน notificationTitle ใน I18nService
    notif_plan_submitted_title: 'รออนุมัติแผนงาน',
    notif_plan_submitted_message: 'ช่าง {technician} เสนอแผนงาน {srNumber} - {customer}',
    notif_plan_approved_title: 'แผนงานได้รับการอนุมัติ',
    notif_plan_approved_message: 'งาน {srNumber} ({customer}) ได้รับการอนุมัติแล้ว',
    notif_job_rescheduled_title: 'งานถูกเลื่อน',
    notif_job_rescheduled_message: 'งาน {srNumber} เลื่อนจาก {fromDate} เป็น {toDate}\nเหตุผล: {reason}',
    notif_cancelled_by_supervisor_title: 'งานถูกยกเลิกโดยหัวหน้า',
    notif_cancelled_by_supervisor_message: 'งาน {srNumber} ({customer}) ถูกยกเลิก\nเหตุผล: {reason}',
    notif_cancelled_by_technician_title: 'ช่างขอยกเลิกงาน',
    notif_cancelled_by_technician_message: '{technician} ยกเลิกงาน {srNumber} ({customer})\nเหตุผล: {reason}',
    notif_overdue_own_title: 'งานค้างเกินกำหนด',
    notif_overdue_own_message: 'งาน {srNumber} ({customer}) ค้าง {days} วัน กรุณาอัปเดตสถานะหรือเลื่อนงาน',
    notif_overdue_team_title: 'แจ้งเตือนงานค้าง',
    notif_overdue_team_message: 'งาน {srNumber} ของ {technician} ค้าง {days} วัน',
    dashboardTitle: 'แดชบอร์ดช่าง', colAssigned: 'งานที่ได้รับ', colCancelRate: 'อัตรายกเลิก',
    colRescheduled: 'เลื่อนงาน', colHoursWorked: 'ชั่วโมงที่ทำ', colDaysWorked: 'วันที่ทำงาน',
    selectTechHint: 'คลิกชื่อช่างเพื่อดูรายละเอียด', jobTypeBreakdown: 'สัดส่วนประเภทงาน',
    dailyCalendar: 'วันที่ทำงานในเดือนนี้', jobList: 'รายการงานทั้งหมด', noJobsThisMonth: 'ไม่มีงานในเดือนนี้',
    noJobsThisYear: 'ไม่มีงานในปีนี้',
    colDuration: 'ระยะเวลา', viewByMonth: 'รายเดือน', viewByYear: 'รายปี',
    monthlyBreakdown: 'สรุปรายเดือน',
    scopeAssigned: 'จากงานที่ได้รับทั้งหมด', scopeCompleted: 'จากงานที่เสร็จสิ้น', scopeCancelled: 'จากงานที่ยกเลิกแล้ว',
    scopeOverdue: 'จากงานที่ค้างเกินกำหนด', scopeRescheduled: 'จากงานที่เคยเลื่อน',
    rescheduledCountLabel: 'เลื่อน', timesWord: 'ครั้ง', totalLabel: 'รวมทุกคน',
    repairStatusLabel: 'สถานะการซ่อม', repairDoneYes: 'ซ่อมเสร็จแล้ว', repairDoneNo: 'ยังไม่เสร็จ',
    repairIncompleteReason: 'สาเหตุที่ยังไม่เสร็จ', repairIncompleteReasonPh: 'ระบุสาเหตุที่งานซ่อมยังไม่เสร็จ',
    installationDelivered: 'ส่งมอบเครื่องให้ลูกค้าแล้ว',
    toastNeedRepairStatus: 'กรุณาเลือกสถานะการซ่อม', toastNeedRepairReason: 'กรุณาระบุสาเหตุที่ยังซ่อมไม่เสร็จ',
    deliveredYes: 'ส่งมอบแล้ว', deliveredNo: 'ยังไม่ส่งมอบ',
    // คำแปลของ error code จาก backend ดูฟังก์ชัน errorMessage ใน I18nService
    genericError: 'เกิดข้อผิดพลาด',
    missing_required_fields: 'กรุณากรอกข้อมูลให้ครบถ้วน',
    username_exists: 'มีชื่อผู้ใช้นี้อยู่แล้ว',
    missing_login_fields: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน',
    user_not_found: 'ไม่พบผู้ใช้งานนี้',
    role_not_allowed: 'บัญชีของคุณไม่มีสิทธิ์ใช้งานส่วนนี้',
    session_user_not_found: 'ไม่พบบัญชีผู้ใช้ กรุณาเข้าสู่ระบบใหม่',
    account_deactivated: 'บัญชีนี้ถูกปิดใช้งาน',
    token_expired: 'หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่',
    invalid_token: 'การเข้าสู่ระบบไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่',
    no_token: 'กรุณาเข้าสู่ระบบก่อน',
    photo_too_large: 'ไฟล์รูปใหญ่เกินไป (ไม่เกิน {maxMb} MB ต่อรูป)',
    too_many_photos: 'อัปโหลดได้ครั้งละไม่เกิน {maxFiles} รูป',
    photo_type_invalid: 'รองรับเฉพาะไฟล์รูปภาพ jpg, png และ webp',
    cannot_deactivate_self: 'ไม่สามารถระงับการใช้งานบัญชีของตัวเองได้',
    user_inactive: 'กรุณาเปิดใช้งานผู้ใช้นี้ก่อนแก้ไขข้อมูลอื่น',
    deactivate_reason_required: 'กรุณาระบุเหตุผลที่ปิดใช้งาน',
    activate_reason_required: 'กรุณาระบุเหตุผลที่เปิดใช้งาน',
    work_order_not_found: 'ไม่พบงานนี้',
    not_authorized_view_order: 'ไม่มีสิทธิ์ดูงานนี้',
    not_authorized: 'ไม่มีสิทธิ์ดำเนินการนี้',
    not_authorized_reschedule: 'ไม่มีสิทธิ์เลื่อนงานนี้',
    not_authorized_region: 'หัวหน้าช่างภาคใต้จัดการได้แค่งานของช่างภาคใต้เท่านั้น',
    not_authorized_cancel: 'ไม่มีสิทธิ์ยกเลิกงานนี้',
    reschedule_fields_required: 'กรุณาระบุวันที่ใหม่และเหตุผล',
    photos_required: 'กรุณาเลือกรูปอย่างน้อย 1 รูป',
    photo_invalid: 'ไฟล์รูปไม่ถูกต้องหรือเสียหาย',
    photo_to_delete_required: 'กรุณาระบุรูปที่ต้องการลบ',
    photo_not_found_on_order: 'ไม่พบรูปนี้ในงาน',
    actual_log_not_found: 'ไม่พบบันทึกงานจริงรายการนี้',
    hospital_location_invalid: 'ตำบลที่เลือกไม่อยู่ในอำเภอและจังหวัดนี้',
    actual_log_already_verified: 'บันทึกงานจริงรายการนี้ตรวจรับไปแล้ว',
    reject_fields_required: 'กรุณาเลือกวันที่และใส่รายละเอียดงานใหม่',
    cancel_reason_required: 'กรุณาระบุเหตุผลการยกเลิก',
    work_order_cancelled: 'ยกเลิกงานสำเร็จ',
    hospital_fields_required: 'กรุณากรอกชื่อโรงพยาบาล และเลือกจังหวัด อำเภอ ตำบล',
    hospital_not_found: 'ไม่พบโรงพยาบาลนี้',
    hospital_has_contracts: 'ไม่สามารถลบได้ เนื่องจากมีสัญญาผูกกับโรงพยาบาลนี้อยู่',
    contract_not_found: 'ไม่พบสัญญานี้',
    contract_fields_required: 'กรุณากรอกข้อมูลสัญญาให้ครบถ้วน',
    ma_interval_range: 'รอบ MA ต้องเป็นจำนวนเดือนระหว่าง 1-12',
    visit_date_required: 'กรุณาระบุวันที่',
    ma_visit_not_found: 'ไม่พบรอบ MA นี้',
    visit_already_assigned_reschedule_hint: 'รอบนี้มอบหมายงานแล้ว กรุณาเลื่อนงานผ่านหน้ารายละเอียดงานแทน',
    technician_required: 'กรุณาเลือกช่างผู้รับผิดชอบ',
    visit_already_assigned: 'รอบ MA นี้มอบหมายงานไปแล้ว',
    notification_not_found: 'ไม่พบการแจ้งเตือนนี้',
    not_pending_approval: 'งานนี้ไม่ได้อยู่ในสถานะรออนุมัติ',
    actual_description_required: 'กรุณากรอกรายละเอียดงานที่ทำได้จริง',
    cannot_cancel_status: 'ไม่สามารถยกเลิกงานที่มีสถานะ "{status}" ได้',
    repair_status_required: 'กรุณาเลือกสถานะการซ่อม',
    repair_incomplete_reason_required: 'กรุณาระบุสาเหตุที่ยังซ่อมไม่เสร็จ',
    current_password_required: 'กรุณากรอกรหัสผ่านปัจจุบันเพื่อเปลี่ยนรหัสผ่าน',
    current_password_incorrect: 'รหัสผ่านปัจจุบันไม่ถูกต้อง',
  },
  en: {
    brand: 'Technician System', langShort: 'EN', themeBtn: 'Toggle light / dark',
    login: 'Sign in', logout: 'Sign out', username: 'Username', password: 'Password',
    showPassword: 'Show password', hidePassword: 'Hide password',
    loginLead: 'Monthly, weekly and daily service schedules for medical equipment teams and dispatchers.',
    access: 'Access levels', accessAll: 'Administrator and lead technician see every technician’s jobs',
    accessOwn: 'Technician sees only their own assigned jobs',
    searchPh: 'Search SR / customer / job type',
    navSchedule: 'Schedule', navMySchedule: 'My schedule', navAdd: 'New job', navJobs: 'Jobs',
    navCancelled: 'Cancelled jobs', navHospitals: 'Customers', navDashboard: 'Tech dashboard',
    team: 'Technicians', clearFilter: 'Clear filters', queueTitle: 'Pending approval and verification', pendingApprovalTag: 'Pending approval',
    myPendingTitle: 'My jobs pending approval or verification', sidebarOpen: 'Overdue and pending',
    viewMonth: 'Month', viewWeek: 'Week', viewDay: 'Day timeline',
    jobsUnit: 'jobs', hoursUnit: 'h', techLoad: 'Hours scheduled this month', statQueued: 'Pending approval/verify',
    scopeAll: 'All technicians', scopeMine: 'My jobs only',
    jobDetail: 'Job detail', back: 'Back', planning: 'Planning', planDate: 'Planned date',
    timeLabel: 'Time', statusLabel: 'Status', customer: 'Customer', site: 'Site', jobType: 'Job type',
    owner: 'Assigned technician', postpone: 'Postpone', cancelJob: 'Cancel job', approvePlan: 'Approve plan',
    updateStatus: 'Log completed work', createdBy: 'Created by', addJob: 'New job',
    uploadPhotos: 'Upload photos', photosLabel: 'Job site photos', selectPhotos: 'Choose photos',
    noPhotosSelected: 'No photos selected', uploading: 'Uploading…', uploaded: 'Uploaded',
    toastPhotosUploaded: 'Photos uploaded', toastNeedPhotos: 'Please select at least 1 photo',
    deletePhotoTitle: 'Delete this photo?', toastPhotoDeleted: 'Photo deleted',
    customerInfo: 'Customer', jobInfo: 'Job details',
    hospitalName: 'Customer / hospital name', selectHospital: '-- select hospital --', selectType: '-- select job type --',
    sitePh: 'e.g. Sung Noen, Korat', jobDesc: 'Description / reported issue', jobDescPh: 'Symptoms, equipment and parts to prepare',
    startTime: 'Start', endTime: 'End', saveJob: 'Save job', cancel: 'Cancel',
    cancelReport: 'Cancelled jobs report', month: 'Month', year: 'Year', foundItems: 'Found', items: 'records',
    colSr: 'SR Number', colHospital: 'Customer', colType: 'Type', colTech: 'Technician', colPlan: 'Planned date',
    colBy: 'Cancelled by', colAt: 'Cancelled at', colReason: 'Reason',
    hospitalSettings: 'Hospital list settings', hospitalAddress: 'Address', hospitalNamePh: 'e.g. Sung Noen',
    hospitalAddressPh: 'e.g. 111 Mittraphap Rd, Nai Mueang, Mueang, Nakhon Ratchasima', addHospital: 'Add hospital', searchList: 'Search list...', delete: 'Delete',
    hospitalFacilityCode: 'Facility code', hospitalFacilityCodePh: 'e.g. 12345',
    contractCreatedBy: 'Added by',
    contractSettings: 'Contract', contractNumber: 'Contract number', contractNumberPh: 'e.g. CT-2026-001',
    auditHistory: 'Change history', auditColTime: 'Time', auditColActor: 'By', auditColAction: 'Action',
    auditColItem: 'Item', auditColChanges: 'Details', auditActionCreate: 'Added', auditActionUpdate: 'Edited',
    auditActionDelete: 'Deleted', auditTypeAll: 'All', auditTypeHospital: 'Hospital', auditTypeContract: 'Contract',
    auditTypeUser: 'User', auditActionActivate: 'Activated', auditActionDeactivate: 'Deactivated',
    auditPasswordChanged: 'Password changed',
    auditSearchPh: 'Search item or person...', auditEmpty: 'No changes recorded yet',
    contractStart: 'Start date', contractEnd: 'End date', contractMaInterval: 'MA interval',
    dateRangeError: 'End date must be after start date',
    contractMaIntervalPh: 'e.g. 3', contractMaIntervalSuffix: 'months/visit',
    addContract: 'Add contract', editContractTitle: 'Edit contract',
    toastContract: 'Contract added', toastContractUpdated: 'Changes saved',
    contractVisits: 'MA visits', contractVisitsTitle: 'MA schedule', contractVisitSeq: 'Visit #',
    contractNoVisits: 'No MA visits fall within this contract', toastVisitUpdated: 'Date saved', close: 'Close',
    contractAssign: 'Assign', contractSelectTechnician: '-- select technician --', contractViewDetail: 'View detail',
    contractVisitDate: 'Date', contractVisitTech: 'Technician', contractVisitPending: 'Pending assignment',
    toastVisitAssigned: 'Job assigned',
    contractStatus: 'Status', contractStatusActive: 'Active', contractStatusExpiring: 'Expiring soon', contractStatusExpired: 'Expired',
    maCurrentCycle: 'Current MA',
    edit: 'Edit', editHospitalTitle: 'Edit hospital', toastHospitalUpdated: 'Changes saved',
    allOf: 'Showing', cancelWarn: 'Cancelling a job cannot be undone. Please state a clear reason.',
    cancelReason: 'Cancellation reason', cancelReasonPh: 'e.g. customer cancelled, parts not ready, higher-priority job...',
    commonReasons: 'Common reasons (click to use):', confirmCancel: 'Confirm cancellation',
    newDate: 'New date', postponeReason: 'Reason for postponing', postponeReasonPh: 'Explain why this job must move...',
    confirmPostpone: 'Confirm postpone',
    logoutTitle: 'Sign out', logoutBody: 'Sign out now? Anything typed but not saved will be lost.',
    logoutConfirm: 'Yes, sign out', stayIn: 'Stay signed in',
    roleAdmin: 'Administrator', roleSupervisor: 'Lead technician', roleTechnician: 'Technician',
    overdueAlert: 'Overdue jobs', overdueDaysSuffix: 'days', viewDetail: 'View detail',
    noOverdueJobs: 'No overdue jobs', noPendingJobs: 'No jobs pending approval or verification',
    actualDate: 'Actual date', actualLocation: 'Actual location', actualDescription: 'Description of work performed',
    save: 'Save', rescheduleHistory: 'Reschedule history', reasonWord: 'Reason', byWord: 'By',
    cancelledInfo: 'This job has been cancelled', cancelledBy: 'Cancelled by', cancelledAt: 'Cancelled at',
    approvalNoteLabel: 'Note',
    approvalHistoryLabel: 'Approval history', jobTimelineLabel: 'Job history', approvedWord: 'Approved', verifyActual: 'Verify', verifyingActual: 'Verifying...', pendingVerify: 'Pending verification', verifiedBy: 'Verified by', toastActualVerified: 'Actual log verified', rejectActual: 'Reject', rejectedBy: 'Rejected by', followUpJob: 'Follow-up job', parentJob: 'Follow-up of', rejectTitle: 'Reject actual log', rejectBody: 'A new approved job will be created for the same technician, using the same SR number with a suffix, and this job will be marked completed', followUpDate: 'New job date', followUpDescription: 'Details / reported symptoms', rejectConfirm: 'Reject and create new job', toastFollowUpCreated: 'New job created',
    today: 'Today', prev: 'Prev', next: 'Next', noResults: 'No results', loading: 'Loading...',
    pageFirst: 'First page', pagePrev: 'Previous', pageLast: 'Last page',
    saving: 'Saving…', saved: 'Saved', approving: 'Approving…', approvedDone: 'Approved',
    cancelling: 'Cancelling…', cancelledDone: 'Cancelled', postponing: 'Rescheduling…', postponedDone: 'Rescheduled',
    approveTitle: 'Approve plan', approveBody: 'Once approved the job is locked into the technician’s schedule and everyone involved is notified.',
    reviewEdit: 'Edit first', yesConfirm: 'Yes, confirm', confirmStep: 'Review before confirming',
    irreversible: 'This action cannot be undone', confirmCancelQ: 'Confirm cancellation of',
    toastLogin: 'Signed in', toastSaved: 'New job saved', toastApproved: 'Plan approved',
    invalidCredentials: 'Incorrect username or password. Please check and try again.',
    remainingAttemptsPrefix: '', remainingAttemptsSuffix: 'attempt(s) left before lockout',
    loginLockedPrefix: 'Too many failed attempts. Try again in', loginLockedSuffix: 'minute(s).',
    accountDeactivated: 'Account is deactivated', signInFailed: 'Sign in failed',
    serverError: 'Something went wrong on the server. Please try again.',
    toastCancelled: 'Job cancelled', toastPostponed: 'Job rescheduled, pending approval', toastStatus: 'Job status updated',
    toastHospital: 'Hospital added', toastDeleted: 'Record deleted', toastFilterCleared: 'Filters cleared',
    toastNeedReason: 'Please state a reason first',
    navUsers: 'User settings', userSettings: 'User settings', addUser: 'Add user',
    role: 'Role', status: 'Status', active: 'Active', inactive: 'Deactivated',
    activate: 'Activate', deactivate: 'Deactivate', usernamePh: 'e.g. somchai',
    fullNamePh: 'e.g. Somchai Jaidee', passwordPh: 'At least 6 characters', optional: '(optional)',
    colAvatar: 'Photo', colUsername: 'Username', colFullName: 'Full name', colRole: 'Role', colStatus: 'Status',
    province: 'Province', colProvince: 'Province', selectProvince: 'Select province', addressLine: 'House no., village, road', addressLinePh: 'e.g. 111 Moo 1 Niwet Rat Rd.', district: 'District', districtBkk: 'District (Khet)', subdistrict: 'Subdistrict', subdistrictBkk: 'Subdistrict (Khwaeng)', postalCode: 'Postal code', selectDistrict: 'Select district', selectDistrictBkk: 'Select district', selectSubdistrict: 'Select subdistrict', selectSubdistrictBkk: 'Select subdistrict', typeToSearch: 'Type to search', selectProvinceFirst: 'Select a province first', selectDistrictFirst: 'Select a district first',
    region: 'Region', regionAuto: 'Set automatically from province',
    toastUserAdded: 'User added', toastUserUpdated: 'Changes saved',
    cannotDeactivateSelf: 'You cannot deactivate your own account', confirmDeactivate: 'Deactivate this account?',
    confirmActivate: 'Reactivate this account?',
    deactivateReason: 'Reason for deactivation', deactivateReasonPh: 'e.g. resigned, transferred',
    activateReason: 'Reason for reactivation', activateReasonPh: 'e.g. returned to work',
    myProfile: 'My profile', email: 'Email', phone: 'Phone number',
    changePassword: 'Change password', currentPassword: 'Current password', newPassword: 'New password',
    newPasswordPh: 'Leave blank to keep your current password', toastProfileUpdated: 'Profile updated',
    changeAvatar: 'Change photo', removeAvatar: 'Remove photo',
    undoAvatar: 'Undo', avatarPendingHint: 'Not saved yet, press Save to apply',
    toastAvatarUpdated: 'Profile photo updated', toastAvatarRemoved: 'Profile photo removed',
    notifications: 'Notifications', markAllRead: 'Mark all read', noNotifications: 'No notifications',
    notif_plan_submitted_title: 'Plan awaiting approval',
    notif_plan_submitted_message: '{technician} submitted plan {srNumber} - {customer}',
    notif_plan_approved_title: 'Plan approved',
    notif_plan_approved_message: 'Job {srNumber} ({customer}) has been approved',
    notif_job_rescheduled_title: 'Job rescheduled',
    notif_job_rescheduled_message: 'Job {srNumber} moved from {fromDate} to {toDate}\nReason: {reason}',
    notif_cancelled_by_supervisor_title: 'Job cancelled by supervisor',
    notif_cancelled_by_supervisor_message: 'Job {srNumber} ({customer}) was cancelled\nReason: {reason}',
    notif_cancelled_by_technician_title: 'Technician cancelled a job',
    notif_cancelled_by_technician_message: '{technician} cancelled job {srNumber} ({customer})\nReason: {reason}',
    notif_overdue_own_title: 'Job overdue',
    notif_overdue_own_message: 'Job {srNumber} ({customer}) is {days} day(s) overdue. Please update its status or reschedule',
    notif_overdue_team_title: 'Overdue job alert',
    notif_overdue_team_message: 'Job {srNumber} of {technician} is {days} day(s) overdue',
    dashboardTitle: 'Technician dashboard', colAssigned: 'Assigned', colCancelRate: 'Cancel rate',
    colRescheduled: 'Rescheduled', colHoursWorked: 'Hours worked', colDaysWorked: 'Days worked',
    selectTechHint: 'Click a technician to see detail', jobTypeBreakdown: 'Job type breakdown',
    dailyCalendar: 'Days worked this month', jobList: 'All jobs', noJobsThisMonth: 'No jobs this month',
    noJobsThisYear: 'No jobs this year',
    colDuration: 'Duration', viewByMonth: 'Monthly', viewByYear: 'Yearly',
    monthlyBreakdown: 'Monthly breakdown',
    scopeAssigned: 'from all assigned jobs', scopeCompleted: 'from completed jobs', scopeCancelled: 'from cancelled jobs',
    scopeOverdue: 'from overdue jobs', scopeRescheduled: 'from rescheduled jobs',
    rescheduledCountLabel: 'moved', timesWord: 'times', totalLabel: 'Total (all)',
    repairStatusLabel: 'Repair status', repairDoneYes: 'Repair completed', repairDoneNo: 'Not completed yet',
    repairIncompleteReason: 'Reason not completed', repairIncompleteReasonPh: 'State why the repair is not finished',
    installationDelivered: 'Delivered to customer',
    toastNeedRepairStatus: 'Please select the repair status', toastNeedRepairReason: 'Please state the reason it is not finished',
    deliveredYes: 'Delivered', deliveredNo: 'Not delivered yet',
    // คำแปลของ error code จาก backend ดูฟังก์ชัน errorMessage ใน I18nService
    genericError: 'An error occurred',
    missing_required_fields: 'Please provide all required fields',
    username_exists: 'Username already exists',
    missing_login_fields: 'Please provide username and password',
    user_not_found: 'User not found',
    role_not_allowed: 'Your account is not allowed to use this section',
    session_user_not_found: 'Account not found, please sign in again',
    account_deactivated: 'This account is deactivated',
    token_expired: 'Your session has expired, please sign in again',
    invalid_token: 'Invalid sign-in, please sign in again',
    no_token: 'Please sign in first',
    photo_too_large: 'Photo is too large (max {maxMb} MB per photo)',
    too_many_photos: 'You can upload at most {maxFiles} photos at a time',
    photo_type_invalid: 'Only jpg, png and webp images are supported',
    cannot_deactivate_self: 'You cannot deactivate your own account',
    user_inactive: 'Reactivate this user before editing other fields',
    deactivate_reason_required: 'Please provide a reason for deactivation',
    activate_reason_required: 'Please provide a reason for reactivation',
    work_order_not_found: 'Work order not found',
    not_authorized_view_order: 'Not authorized to view this order',
    not_authorized: 'Not authorized',
    not_authorized_reschedule: 'Not authorized to reschedule',
    not_authorized_region: 'Southern-region supervisors can only manage jobs of southern-region technicians',
    not_authorized_cancel: 'Not authorized to cancel this job',
    reschedule_fields_required: 'New date and reason are required',
    photos_required: 'Please select at least 1 photo',
    photo_invalid: 'Photo file is invalid or corrupted',
    photo_to_delete_required: 'Please specify which photo to delete',
    photo_not_found_on_order: 'Photo not found on this work order',
    actual_log_not_found: 'Actual log entry not found',
    hospital_location_invalid: 'Subdistrict does not belong to the selected district and province',
    actual_log_already_verified: 'This actual log entry is already verified',
    reject_fields_required: 'Please provide the new date and description',
    cancel_reason_required: 'Please state a reason for cancelling',
    work_order_cancelled: 'Cancelled successfully',
    hospital_fields_required: 'Please provide hospital name, province, district and subdistrict',
    hospital_not_found: 'Hospital not found',
    hospital_has_contracts: 'Cannot delete: contracts are linked to this hospital',
    contract_not_found: 'Contract not found',
    contract_fields_required: 'Please provide all contract fields',
    ma_interval_range: 'MA interval must be between 1-12 months',
    visit_date_required: 'Please provide a date',
    ma_visit_not_found: 'MA visit not found',
    visit_already_assigned_reschedule_hint: 'This visit is already assigned — reschedule it from the job detail page instead',
    technician_required: 'Please select a technician',
    visit_already_assigned: 'This MA visit has already been assigned',
    notification_not_found: 'Notification not found',
    not_pending_approval: 'Work order is not pending approval',
    actual_description_required: 'Actual description is required',
    cannot_cancel_status: 'Cannot cancel a work order with status "{status}"',
    repair_status_required: 'Please select the repair status',
    repair_incomplete_reason_required: 'Please state why the repair is not finished',
    current_password_required: 'Current password is required to change password',
    current_password_incorrect: 'Current password is incorrect',
  }
};

const STATUS_LABEL: Record<Lang, Record<string, string>> = {
  th: {
    draft: 'ร่าง', pending_approval: 'รออนุมัติ', approved: 'อนุมัติแล้ว', in_progress: 'กำลังดำเนินการ',
    completed: 'เสร็จสิ้น', overdue: 'ค้างเกินกำหนด', cancelled: 'ยกเลิกแล้ว', rescheduled: 'เลื่อนแล้ว'
  },
  en: {
    draft: 'Draft', pending_approval: 'Pending', approved: 'Approved', in_progress: 'In progress',
    completed: 'Completed', overdue: 'Overdue', cancelled: 'Cancelled', rescheduled: 'Rescheduled'
  }
};

const TYPE_LABEL_EN: Record<string, string> = {
  'MA': 'MA (Preventive)', 'ติดตั้ง': 'Installation', 'ซ่อม': 'Repair', 'อื่นๆ': 'Other'
};

const ROLE_KEY: Record<string, string> = {
  admin: 'roleAdmin', supervisor: 'roleSupervisor', technician: 'roleTechnician'
};

@Injectable({ providedIn: 'root' })
export class I18nService {
  private langSubject = new BehaviorSubject<Lang>(this.loadInitial());
  public lang$ = this.langSubject.asObservable();

  private loadInitial(): Lang {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'th';
  }

  get lang(): Lang {
    return this.langSubject.value;
  }

  get t(): Record<string, string> {
    return DICT[this.lang];
  }

  toggle(): void {
    this.set(this.lang === 'th' ? 'en' : 'th');
  }

  set(lang: Lang): void {
    this.langSubject.next(lang);
    localStorage.setItem(STORAGE_KEY, lang);
  }

  statusLabel(status: string): string {
    return STATUS_LABEL[this.lang][status] || status;
  }

  roleLabel(role: string): string {
    const key = ROLE_KEY[role];
    return key ? this.t[key] : role;
  }

  typeLabel(workType: string): string {
    if (this.lang === 'th') return workType;
    return TYPE_LABEL_EN[workType] || workType;
  }

  // backend ส่งมาเป็น code กลางๆ ไม่ผูกภาษา เพื่อให้แสดง error ตามภาษาที่ผู้ใช้เลือกไว้
  errorMessage(err: any, fallback?: string): string {
    const code = err?.error?.code;
    if (code && this.t[code]) {
      return this.fill(this.t[code], err?.error?.data);
    }
    return err?.error?.message || fallback || this.t['genericError'];
  }

  // แจ้งเตือนใหม่มี code ให้ประกอบข้อความตามภาษาที่เลือก
  // แจ้งเตือนเก่าที่ไม่มี code ใช้ข้อความภาษาไทยที่ server เก็บไว้ตามเดิม
  notificationTitle(n: { code?: string | null; data?: any; title: string }): string {
    const template = n.code && this.t[`notif_${n.code}_title`];
    // แจ้งเตือนเก่าบางอันมีอีโมจิติดหน้าหัวข้อ ตัดออกเพราะหน้าเว็บแสดงไอคอนเส้นแทนแล้ว
    return template ? this.fill(template, n.data) : n.title.replace(/^[←-⯿\u{1F000}-\u{1FAFF}️\s]+/u, '');
  }

  notificationMessage(n: { code?: string | null; data?: any; message: string }): string {
    const template = n.code && this.t[`notif_${n.code}_message`];
    return template ? this.fill(template, n.data) : n.message;
  }

  // แทน {key} ด้วยค่าใน data สถานะแปลเป็นคำตามภาษา ส่วนช่องที่ชื่อลงท้ายด้วย Date แสดงปีตามภาษา
  private fill(template: string, data: any): string {
    if (!data || typeof data !== 'object') return template;
    let msg = template;
    for (const [key, value] of Object.entries(data)) {
      let display = String(value);
      if (key === 'status') display = this.statusLabel(display);
      else if (key.endsWith('Date')) display = this.formatDateOnly(display);
      msg = msg.split(`{${key}}`).join(display);
    }
    return msg;
  }

  // วันที่ YYYY-MM-DD แสดงเป็น วว/ดด/ปปปป และบวก 543 เป็น พ.ศ. ตอนภาษาไทย ให้ตรงกับ localDate pipe
  formatDateOnly(value: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return value;
    const year = this.lang === 'th' ? Number(m[1]) + 543 : Number(m[1]);
    return `${m[3]}/${m[2]}/${year}`;
  }
}
