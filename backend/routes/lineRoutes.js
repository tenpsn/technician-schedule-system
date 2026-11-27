const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const User = require('../models/User');
const Hospital = require('../models/Hospital');
const WorkOrder = require('../models/WorkOrder');
const { createWorkOrder, approveWorkOrder, rescheduleWorkOrder, cancelWorkOrder, logActualWork, verifyActualLog, rejectActualLog, addPhotos, CANCELLABLE_STATUSES } = require('../services/workOrderService');
const { saveCompressedPhoto } = require('../middleware/upload');
const { isAddJobMessage, parseAddJobMessage, parseThaiDate, parseTimeRange } = require('../utils/lineJobParser');
const lineSession = require('../utils/lineSession');
const loginAttempts = require('../utils/loginAttempts');
const { formatThaiDate } = require('../utils/dateFormat');
const { isSupervisorRole, isBlockedByRegion, isRegionRestricted, RESTRICTED_SUPERVISOR_REGION } = require('../config/roles');
const { WORK_TYPES, OTHER_TYPE, isRepairType, isInstallationType } = require('../config/workTypes');
const logger = require('../config/logger');

const router = express.Router();

const LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';

const HELP_TEXT =
`พิมพ์ "เพิ่มงาน" แล้วบอทจะถามข้อมูลทีละอย่าง
หรือพิมพ์ข้อมูลทั้งหมดในข้อความเดียวก็ได้

เพิ่มงาน
ลูกค้า: ชื่อลูกค้า (ถ้าตรงกับชื่อ รพ. ในระบบ จะเติมสถานที่ให้อัตโนมัติ)
สถานที่: สถานที่ปฏิบัติงาน
ประเภทงาน: MA / ติดตั้ง / ซ่อม
วันที่: 20/09/2026
เวลา: 09:00-12:00
รายละเอียด: รายละเอียดงาน (ไม่บังคับ)

พิมพ์ "เลื่อนงาน", "ยกเลิกงาน", "บันทึกงานจริง" หรือ "ส่งรูป" แล้วบอทจะถามเลขที่งานและข้อมูลที่ต้องใช้ทีละขั้น`;

const LOGIN_SWITCH_TEXT =
`ต้องการเปลี่ยนบัญชีที่เชื่อมไว้ พิมพ์ "login" แล้วบอทจะถามทีละขั้น
หรือพิมพ์บรรทัดเดียว: login ชื่อผู้ใช้ รหัสผ่าน`;

const ADD_JOB_PROMPTS = {
  customerName: 'พิมพ์ชื่อลูกค้า/โรงพยาบาล',
  customerLocation: 'ไม่พบชื่อนี้ในฐานข้อมูล รพ. กรุณาพิมพ์สถานที่ปฏิบัติงาน',
  workType: `ประเภทงาน\n\n${WORK_TYPES.map((opt, i) => `${i + 1}. ${opt}`).join('\n')}`,
  workTypeOther: 'อื่นๆ โปรดระบุ',
  plannedDate: 'วันที่ปฏิบัติงาน เช่น 15/09/2026',
  plannedTime: 'เวลา (HH:MM-HH:MM) เช่น 09:00-12:00\nหรือกดเลือกเวลาเริ่มจากปุ่มด้านล่าง',
  description: 'รายละเอียดงาน (ถ้าไม่มีพิมพ์ - หรือ ข้าม)'
};

// ใช้หยุดขั้นตอนทีละขั้นที่กำลังทำอยู่ จงใจไม่ใช้คำว่ายกเลิกเพราะซ้ำกับคำสั่งยกเลิกงานอีกตัว กันสับสน
const ABORT_KEYWORDS = ['หยุด'];
const SKIP_KEYWORDS = ['ข้าม', 'ไม่มี', 'ไม่ระบุ', '-', 'skip'];
const isSkip = (value) => SKIP_KEYWORDS.includes(value.toLowerCase());

// สถานะที่ทำแต่ละอย่างได้ ต้องตรงกับ canReschedule และ canUpdateActual ใน work-order-detail.component.ts
const RESCHEDULABLE_STATUSES = ['approved', 'pending_approval', 'overdue'];
const ACTUAL_LOGGABLE_STATUSES = ['approved', 'overdue'];

const STATUS_LABEL_TH = {
  draft: 'ร่าง', pending_approval: 'รออนุมัติ', approved: 'อนุมัติแล้ว', in_progress: 'กำลังดำเนินการ',
  completed: 'เสร็จสิ้น', overdue: 'ค้างเกินกำหนด', cancelled: 'ยกเลิกแล้ว'
};
const statusLabel = (status) => STATUS_LABEL_TH[status] || status;

const REGION_DENIED_TEXT = 'หัวหน้าช่างภาคใต้จัดการได้แค่งานของช่างภาคใต้เท่านั้น';

// แปล error code จาก workOrderService เป็นภาษาไทย ให้ตรงกับที่หน้าเว็บแสดง ดู i18n.service.ts
const SERVICE_ERROR_TH = {
  not_pending_approval: 'งานนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว',
  cannot_cancel_status: 'งานนี้ยกเลิกไม่ได้ในสถานะปัจจุบัน',
  actual_description_required: 'กรุณาระบุรายละเอียดงานที่ทำได้จริง',
  repair_status_required: 'กรุณาเลือกสถานะการซ่อม',
  repair_incomplete_reason_required: 'กรุณาระบุสาเหตุที่ยังซ่อมไม่เสร็จ',
  actual_log_not_found: 'ไม่พบบันทึกงานจริงรายการนี้',
  actual_log_already_verified: 'บันทึกงานจริงรายการนี้ตรวจรับไปแล้ว',
  reject_fields_required: 'กรุณาระบุวันที่และรายละเอียดงานใหม่'
};

const serviceErrorText = (error) => {
  if (SERVICE_ERROR_TH[error.code]) return SERVICE_ERROR_TH[error.code];
  logger.error(`LINE action error: ${error.message}`);
  return 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง';
};

const RESCHEDULE_PROMPTS = {
  srNumber: 'พิมพ์เลขที่งานที่ต้องการเลื่อน เช่น SR-202609-0034',
  newDate: 'วันที่ใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026',
  reason: 'เหตุผลที่เลื่อน'
};

const CANCEL_JOB_PROMPTS = {
  srNumber: 'พิมพ์เลขที่งานที่ต้องการยกเลิก เช่น SR-202609-0034',
  reason: 'เหตุผลที่ยกเลิก'
};

const ACTUAL_PROMPTS = {
  srNumber: 'พิมพ์เลขที่งานที่ต้องการบันทึกผลจริง เช่น SR-202609-0034',
  actualDate: 'วันที่ทำงานจริง (วว/ดด/ปปปป) เช่น 20/09/2026',
  actualTime: 'เวลาที่ทำงานจริง (HH:MM-HH:MM) เช่น 09:00-12:00\nหรือกดเลือกเวลาเริ่มจากปุ่มด้านล่าง',
  actualLocation: 'สถานที่จริง',
  actualDescription: 'รายละเอียดงานที่ทำได้จริง',
  repairCompleted: 'งานซ่อมนี้เสร็จหรือยัง?\n1. เสร็จแล้ว\n2. ยังไม่เสร็จ',
  repairIncompleteReason: 'สาเหตุที่ยังไม่เสร็จ',
  installationDelivered: 'ส่งมอบเครื่องให้ลูกค้าแล้วหรือยัง?\n1. ส่งมอบแล้ว\n2. ยังไม่ส่งมอบ'
};

const APPROVE_HELP_TEXT =
`สำหรับหัวหน้าช่าง/แอดมิน พิมพ์เพื่ออนุมัติงาน
พิมพ์ "รออนุมัติ" เพื่อดูรายการที่รออนุมัติ

อนุมัติ เลขที่งาน
หมายเหตุ: หมายเหตุ (ไม่บังคับ)

เช่น: อนุมัติ SR-202609-0034

ตรวจรับบันทึกงานจริง
พิมพ์ "รอตรวจรับ" เพื่อดูรายการที่รอตรวจรับ
ตรวจรับ เลขที่งาน เช่น: ตรวจรับ SR-202609-0034
ไม่ผ่าน เลขที่งาน เช่น: ไม่ผ่าน SR-202609-0034
ถ้างานมีหลายรายการรอตรวจรับ ให้ใส่ลำดับต่อท้าย เช่น: ตรวจรับ SR-202609-0034 2
กดไม่ผ่านแล้วบอทจะถามวันที่ เวลา และรายละเอียด เพื่อสร้างงานใหม่เลข SR เดิมต่อท้าย -2`;

const LINK_HELP_TEXT =
  'ยังไม่ได้เชื่อมบัญชี พิมพ์ "login" แล้วบอทจะถามทีละขั้น\nหรือพิมพ์บรรทัดเดียว: login ชื่อผู้ใช้ รหัสผ่าน';

const LOGIN_PROMPTS = {
  username: 'พิมพ์ชื่อผู้ใช้',
  password: 'พิมพ์รหัสผ่าน'
};

const APPROVE_KEYWORD = /^อนุมัติ\s+(\S+)/;
const isApproveMessage = (text) => APPROVE_KEYWORD.test(text.trim());

const verifySignature = (req) => {
  const signature = req.headers['x-line-signature'];
  if (!signature || !req.rawBody) return false;
  const expected = crypto
    .createHmac('sha256', process.env.LINE_CHANNEL_SECRET)
    .update(req.rawBody)
    .digest('base64');
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const REPLY_MAX_ATTEMPTS = 3;

// ปุ่มให้กดแทนการพิมพ์ LINE ใส่ได้ไม่เกิน 13 ปุ่ม และชื่อปุ่มยาวไม่เกิน 20 ตัวอักษร
const MAX_QUICK_REPLY = 13;
const QUICK_REPLY_LABEL_MAX = 20;
const STOP_BUTTON = 'หยุด';
const SKIP_TEXT = 'ข้าม';
const SUPERVISOR_MENU = ['รออนุมัติ', 'รอตรวจรับ'];
const SINGLE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// เมนูหลักของทุกคนอยู่ใน Rich Menu ที่ตั้งใน LINE OA Manager
// ที่นี่เพิ่มแค่ปุ่มของหัวหน้าช่าง เพราะ Rich Menu แยกตามตำแหน่งไม่ได้
const menuButtons = (user) => (isSupervisorRole(user.role) ? SUPERVISOR_MENU : []);

// ปุ่มแบบข้อความ กดแล้วเหมือนพิมพ์ข้อความนั้นเอง
const messageAction = (label, text = label) => ({ type: 'message', label, text });
// ปุ่มที่ส่งข้อมูลกลับมาที่ระบบโดยตรง ใช้กับปุ่มยืนยันของหัวหน้า
const postbackAction = (label, data, displayText) => ({ type: 'postback', label, data, displayText });
// ปุ่มเปิดปฏิทินหรือนาฬิกาของ LINE ผลที่เลือกจะกลับมาเป็น postback
const pickerAction = (label, mode, extra = {}) => ({ type: 'datetimepicker', label, data: `pick=${mode}`, mode, ...extra });

const toQuickReply = (buttons) => {
  if (!buttons.length) return undefined;
  return {
    items: buttons.slice(0, MAX_QUICK_REPLY).map((button) => {
      const action = typeof button === 'string' ? messageAction(button) : button;
      return { type: 'action', action: { ...action, label: action.label.slice(0, QUICK_REPLY_LABEL_MAX) } };
    })
  };
};

const datePickerButtons = () => [pickerAction('📅 เลือกวันที่', 'date'), STOP_BUTTON];

// ปุ่มแรกของขั้นตอนเวลา ถ้าขั้นนั้นข้ามได้จะมีปุ่มข้ามวางไว้หน้าสุด
const timePickerButtons = (skipLabel) => [
  ...(skipLabel ? [messageAction(skipLabel, SKIP_TEXT)] : []),
  pickerAction('🕘 เวลาเริ่ม', 'time'),
  STOP_BUTTON
];

// บวกนาทีให้เวลาแบบ HH:MM แต่ไม่เกิน 23:59 เพราะนาฬิกาของ LINE เลือกข้ามวันไม่ได้
const addMinutes = (time, minutes) => {
  const [hour, minute] = time.split(':').map(Number);
  const total = Math.min(hour * 60 + minute + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// นาฬิกาเวลาจบเปิดมาที่เวลาเริ่มบวกหนึ่งชั่วโมง และเลือกเวลาเท่ากับหรือก่อนเวลาเริ่มไม่ได้
const endTimePickerButtons = (startTime) => [
  pickerAction('🕔 เวลาจบ', 'time', { initial: addMinutes(startTime, 60), min: addMinutes(startTime, 1) }),
  STOP_BUTTON
];

// รับเวลาได้ทั้งพิมพ์ช่วงเต็ม หรือเลือกเวลาเริ่มแล้วค่อยเลือกเวลาจบ
// ถ้าได้แค่เวลาเริ่มจะจำไว้ใน data แล้วคืนข้อความกับปุ่มที่ต้องถามต่อ
const readTimeInput = (value, data) => {
  if (data.pendingStartTime && SINGLE_TIME_PATTERN.test(value)) {
    const startTime = data.pendingStartTime;
    const range = parseTimeRange(`${startTime}-${value}`);
    // เวลาจบไม่ถูกต้อง ให้ถามแค่เวลาจบใหม่ ไม่ต้องเลือกเวลาเริ่มซ้ำ
    if (!range) {
      return { reply: { text: `เวลาจบต้องหลังเวลาเริ่ม ${startTime}\nกดเลือกเวลาจบใหม่`, buttons: endTimePickerButtons(startTime) } };
    }
    delete data.pendingStartTime;
    return { range };
  }
  if (SINGLE_TIME_PATTERN.test(value)) {
    data.pendingStartTime = value;
    return { reply: { text: `เวลาเริ่ม ${value}\nกดเลือกเวลาจบ หรือพิมพ์ เช่น 12:30`, buttons: endTimePickerButtons(value) } };
  }
  delete data.pendingStartTime;
  return { range: parseTimeRange(value) };
};

// งานของคนนี้ที่ทำขั้นต่อไปได้ ทำเป็นปุ่มให้กดเลือกแทนการพิมพ์เลขที่งาน
const orderButtons = async (user, statusWhere, direction = 'ASC') => {
  const orders = await WorkOrder.findAll({
    where: { technicianId: user.id, status: statusWhere },
    attributes: ['srNumber'],
    order: [['plannedDate', direction]],
    limit: MAX_QUICK_REPLY - 1
  });
  return [...orders.map((order) => order.srNumber), STOP_BUTTON];
};

// ข้อความชวนกดปุ่มเลือกงาน ใส่เฉพาะตอนที่มีงานให้เลือกจริง
const pickOrderHint = (buttons) => (buttons.length > 1 ? '\nหรือกดเลือกงานจากปุ่มด้านล่าง' : '');

// DNS ของ api.line.me ในเน็ตเวิร์กออฟฟิศนี้บางครั้งหลุดแล้วกลับมาใช้ได้เอง
// retry รอบเดียวทันทีไม่พอ ต้องรอสักครู่แล้วลองใหม่หลายรอบ
const replyText = async (replyToken, text, buttons = [], attempt = 1) => {
  let res;
  try {
    res = await fetch(LINE_REPLY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`
      },
      body: JSON.stringify({ replyToken, messages: [{ type: 'text', text, quickReply: toQuickReply(buttons) }] }),
      // ถ้าไม่ตั้ง timeout นี้ DNS ที่ค้างจะรอ undici ประมาณ 10 วินาทีกว่าจะยอมแพ้เอง
      // ตั้งให้ fail เร็วขึ้นเพื่อให้ retry มีเวลาช่วยจริง
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) {
    if (attempt < REPLY_MAX_ATTEMPTS) {
      logger.warn(`LINE reply network error (attempt ${attempt}/${REPLY_MAX_ATTEMPTS}), retrying: ${error.message}`);
      await sleep(800 * attempt);
      return replyText(replyToken, text, buttons, attempt + 1);
    }
    logger.error(`LINE reply failed after ${REPLY_MAX_ATTEMPTS} attempts: ${error.message}`);
    return;
  }
  if (!res.ok) {
    logger.error(`LINE reply failed: ${res.status} ${await res.text()}`);
  }
};

const finishLogin = async (user, lineUserId, replyToken) => {
  // lineUserId เป็นค่า unique ถ้าจะเปลี่ยนบัญชีที่ผูกไว้ต้องปลดจากบัญชีเดิมก่อน
  // ไม่งั้น save ด้านล่างจะพังเพราะ unique constraint
  await User.update({ lineUserId: null }, { where: { lineUserId, id: { [Op.ne]: user.id } } });

  user.lineUserId = lineUserId;
  await user.save();
  logger.info(`LINE account linked: ${user.username}`);
  const roleHelp = isSupervisorRole(user.role) ? `\n\n${APPROVE_HELP_TEXT}` : '';
  return replyText(replyToken,
    `เชื่อมบัญชีสำเร็จ สวัสดีคุณ ${user.fullName}\n\n${HELP_TEXT}${roleHelp}\n\n${LOGIN_SWITCH_TEXT}`, menuButtons(user));
};

// จงใจใช้ข้อความเดียวกันไม่ว่าจะเป็นชื่อผู้ใช้ผิดหรือรหัสผ่านผิด กันคนร้ายไล่เดาว่าชื่อไหนมีจริง
// มีแค่คำเตือนใกล้ถูกล็อกที่จะต่างออกไป
const buildLoginFailMessage = (remainingAttempts) => {
  const base = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
  if (remainingAttempts > 0 && remainingAttempts <= 2) {
    return `${base} (เหลืออีก ${remainingAttempts} ครั้งก่อนถูกล็อกชั่วคราว)`;
  }
  return base;
};

// รูปแบบพิมพ์รวดเดียว login ตามด้วยชื่อผู้ใช้และรหัสผ่านในบรรทัดเดียว
const handleLinkAccount = async (text, lineUserId, replyToken) => {
  const lockedMinutes = loginAttempts.checkLocked(lineUserId);
  if (lockedMinutes) {
    return replyText(replyToken, `ลองรหัสผ่านผิดหลายครั้งเกินไป กรุณาลองใหม่อีกครั้งใน ${lockedMinutes} นาที`);
  }

  const [, username, password] = text.split(/\s+/);
  if (!username || !password) {
    return replyText(replyToken, 'รูปแบบไม่ถูกต้อง พิมพ์: login ชื่อผู้ใช้ รหัสผ่าน');
  }

  const user = await User.findOne({ where: { username } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.password))) {
    const remaining = loginAttempts.recordFailure(lineUserId);
    return replyText(replyToken, buildLoginFailMessage(remaining));
  }

  loginAttempts.recordSuccess(lineUserId);
  return finishLogin(user, lineUserId, replyToken);
};

// รูปแบบทีละขั้น พิมพ์ login เฉยๆ จะเริ่มถามชื่อผู้ใช้แล้วตามด้วยรหัสผ่าน
const startLoginSession = (lineUserId, replyToken) => {
  const lockedMinutes = loginAttempts.checkLocked(lineUserId);
  if (lockedMinutes) {
    return replyText(replyToken, `ลองรหัสผ่านผิดหลายครั้งเกินไป กรุณาลองใหม่อีกครั้งใน ${lockedMinutes} นาที`);
  }
  lineSession.set(lineUserId, { flow: 'login', step: 'username', data: {} });
  return replyText(replyToken,
    `เข้าสู่ระบบ (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\n${LOGIN_PROMPTS.username}`, [STOP_BUTTON]);
};

const handleLoginStep = async (text, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการเข้าสู่ระบบแล้ว');
  }

  const { step, data } = session;

  if (step === 'username') {
    data.username = value;
    lineSession.set(lineUserId, { flow: 'login', step: 'password', data });
    return replyText(replyToken, LOGIN_PROMPTS.password, [STOP_BUTTON]);
  }

  // ขั้นตอนรหัสผ่าน
  lineSession.clear(lineUserId);
  const lockedMinutes = loginAttempts.checkLocked(lineUserId);
  if (lockedMinutes) {
    return replyText(replyToken, `ลองรหัสผ่านผิดหลายครั้งเกินไป กรุณาลองใหม่อีกครั้งใน ${lockedMinutes} นาที`);
  }
  const user = await User.findOne({ where: { username: data.username } });
  if (!user || !user.active || !(await bcrypt.compare(value, user.password))) {
    const remaining = loginAttempts.recordFailure(lineUserId);
    return replyText(replyToken, `${buildLoginFailMessage(remaining)} พิมพ์ "login" เพื่อลองใหม่`);
  }

  loginAttempts.recordSuccess(lineUserId);
  return finishLogin(user, lineUserId, replyToken);
};

// รายชื่อโรงพยาบาลหลักเก็บแค่ชื่อย่อกับที่อยู่ เอาชื่อลูกค้าที่พิมพ์มาเทียบเพื่อเติมสถานที่ให้อัตโนมัติ
// ต้อง escape ตัวอักษร % และ _ ก่อนเพราะ ILIKE ตีความเป็น wildcard ถึงแม้ Sequelize จะกัน SQL injection แล้วก็ตาม
const escapeLikePattern = (str) => str.replace(/[\\%_]/g, (c) => `\\${c}`);

// หัวหน้าภาคใต้เทียบได้แค่โรงพยาบาลภาคใต้ แบบเดียวกับหน้าเว็บ
const findHospitalMatch = async (customerName, user) => {
  const cleaned = escapeLikePattern(customerName.replace(/^รพ\.?\s*/, '').trim());
  const regionWhere = isRegionRestricted(user) ? { region: RESTRICTED_SUPERVISOR_REGION } : {};

  const exact = await Hospital.findOne({ where: { name: { [Op.iLike]: cleaned }, ...regionWhere } });
  if (exact) return exact;

  const partial = await Hospital.findAll({
    where: { name: { [Op.iLike]: `%${cleaned}%` }, ...regionWhere },
    limit: 2
  });
  return partial.length === 1 ? partial[0] : null;
};

const finishAddJob = async (technician, data, replyToken) => {
  let workOrder;
  try {
    workOrder = await createWorkOrder({ technician, ...data });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(technician));
  }
  return replyText(replyToken,
    `เพิ่มงานสำเร็จ\nเลขที่: ${workOrder.srNumber}\nลูกค้า: ${workOrder.customerName}\n` +
    `วันที่: ${formatThaiDate(data.plannedDate)}\n\nสถานะ: รอหัวหน้าอนุมัติ`, menuButtons(technician));
};

// รูปแบบพิมพ์รวดเดียว กรอกทุกฟิลด์พร้อมป้ายกำกับในข้อความเดียว
const handleAddJob = async (text, technician, replyToken) => {
  const result = parseAddJobMessage(text);

  if (!result.ok) {
    if (result.missing) {
      return replyText(replyToken, `กรอกข้อมูลไม่ครบ ขาด: ${result.missing.join(', ')}\n\n${HELP_TEXT}`);
    }
    if (result.invalidDate) {
      return replyText(replyToken, 'รูปแบบวันที่ไม่ถูกต้อง ใช้ วว/ดด/ปปปป เช่น 20/09/2026');
    }
    return replyText(replyToken, 'รูปแบบเวลาไม่ถูกต้อง ใช้ HH:MM-HH:MM เช่น 09:00-12:00 โดยเวลาจบต้องหลังเวลาเริ่ม');
  }

  // ประเภทงานต้องเป็นตัวเลือกเดียวกับฟอร์มเว็บ ถ้าพิมพ์อย่างอื่นมาให้นับเป็นอื่นๆ แล้วจดประเภทที่พิมพ์ไว้ในรายละเอียด
  // เหมือนช่องอื่นๆ โปรดระบุ ในเว็บและแบบถามทีละขั้น
  const typed = result.data.workType;
  const matchedType = WORK_TYPES.find((opt) => opt.toLowerCase() === typed.toLowerCase());
  if (matchedType === OTHER_TYPE) {
    return replyText(replyToken, `ประเภทงาน "${OTHER_TYPE}" กรุณาระบุประเภทงานที่ต้องการแทน เช่น ประเภทงาน: ตรวจเช็คระบบ`);
  }
  if (matchedType) {
    result.data.workType = matchedType;
  } else {
    result.data.workType = OTHER_TYPE;
    const note = `ประเภทงาน: ${typed}`;
    result.data.description = result.data.description ? `${note}\n${result.data.description}` : note;
  }

  if (!result.data.customerLocation) {
    const hospital = await findHospitalMatch(result.data.customerName, technician);
    if (!hospital) {
      return replyText(replyToken,
        `ไม่พบ "${result.data.customerName}" ในฐานข้อมูลโรงพยาบาล กรุณาระบุ "สถานที่:" เพิ่มด้วย`);
    }
    result.data.customerLocation = hospital.address;
  }

  return finishAddJob(technician, result.data, replyToken);
};

// รูปแบบทีละขั้น พิมพ์เพิ่มงานเฉยๆ จะเริ่ม session แล้วถามทีละฟิลด์
const startAddJobSession = (lineUserId, replyToken) => {
  lineSession.set(lineUserId, { flow: 'addJob', step: 'customerName', data: {} });
  return replyText(replyToken,
    `เริ่มเพิ่มงานใหม่ (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\n${ADD_JOB_PROMPTS.customerName}`, [STOP_BUTTON]);
};

const WORK_TYPE_BUTTONS = [...WORK_TYPES, STOP_BUTTON];

const handleAddJobStep = async (text, technician, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการเพิ่มงานแล้ว', menuButtons(technician));
  }

  const { step, data } = session;

  if (step === 'customerName') {
    data.customerName = value;
    const hospital = await findHospitalMatch(value, technician);
    if (hospital) {
      data.customerLocation = hospital.address;
      lineSession.set(lineUserId, { flow: 'addJob', step: 'workType', data });
      return replyText(replyToken, `เติมสถานที่ให้อัตโนมัติ: ${data.customerLocation}\n\n${ADD_JOB_PROMPTS.workType}`, WORK_TYPE_BUTTONS);
    }
    lineSession.set(lineUserId, { flow: 'addJob', step: 'customerLocation', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.customerLocation, [STOP_BUTTON]);
  }

  if (step === 'customerLocation') {
    data.customerLocation = value;
    lineSession.set(lineUserId, { flow: 'addJob', step: 'workType', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.workType, WORK_TYPE_BUTTONS);
  }

  if (step === 'workType') {
    const optionIndex = WORK_TYPES.findIndex(
      (opt, i) => value === String(i + 1) || value.toLowerCase() === opt.toLowerCase()
    );
    if (optionIndex === -1) {
      return replyText(replyToken, `เลือกไม่ถูกต้อง กรุณาพิมพ์ตัวเลข 1-${WORK_TYPES.length}\n\n${ADD_JOB_PROMPTS.workType}`, WORK_TYPE_BUTTONS);
    }
    if (WORK_TYPES[optionIndex] === OTHER_TYPE) {
      lineSession.set(lineUserId, { flow: 'addJob', step: 'workTypeOther', data });
      return replyText(replyToken, ADD_JOB_PROMPTS.workTypeOther, [STOP_BUTTON]);
    }
    data.workType = WORK_TYPES[optionIndex];
    lineSession.set(lineUserId, { flow: 'addJob', step: 'plannedDate', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.plannedDate, datePickerButtons());
  }

  if (step === 'workTypeOther') {
    data.workType = OTHER_TYPE;
    const note = `ประเภทงาน: ${value}`;
    data.description = data.description ? `${note}\n${data.description}` : note;
    lineSession.set(lineUserId, { flow: 'addJob', step: 'plannedDate', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.plannedDate, datePickerButtons());
  }

  if (step === 'plannedDate') {
    const date = parseThaiDate(value);
    if (!date) {
      return replyText(replyToken, 'รูปแบบวันที่ไม่ถูกต้อง ลองใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026', datePickerButtons());
    }
    data.plannedDate = date;
    lineSession.set(lineUserId, { flow: 'addJob', step: 'plannedTime', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.plannedTime, timePickerButtons());
  }

  if (step === 'plannedTime') {
    // ฟิลด์นี้บังคับกรอก ไม่รับข้ามหรือไม่มี เหมือนฟิลด์อื่นที่เป็นตัวเลือก
    const { range, reply } = readTimeInput(value, data);
    if (reply) {
      lineSession.set(lineUserId, { flow: 'addJob', step: 'plannedTime', data });
      return replyText(replyToken, reply.text, reply.buttons);
    }
    if (!range) {
      return replyText(replyToken, 'รูปแบบเวลาไม่ถูกต้อง กรุณาระบุเวลา (HH:MM-HH:MM) เช่น 09:00-12:00 โดยเวลาจบต้องหลังเวลาเริ่ม', timePickerButtons());
    }
    data.plannedStartTime = range.start;
    data.plannedEndTime = range.end;
    lineSession.set(lineUserId, { flow: 'addJob', step: 'description', data });
    return replyText(replyToken, ADD_JOB_PROMPTS.description, [SKIP_TEXT, STOP_BUTTON]);
  }

  // ขั้นตอนรายละเอียด
  if (!isSkip(value)) data.description = value;
  lineSession.clear(lineUserId);
  return finishAddJob(technician, data, replyToken);
};

// แสดงหลังเจองานจาก SR number ให้ช่างเช็คว่าใช่งานที่ต้องการก่อนทำขั้นต่อไป
const orderSummaryLines = (order) =>
  `เลขที่: ${order.srNumber}\nลูกค้า: ${order.customerName}\nสถานที่: ${order.customerLocation}`;

// หาใบงานจากเลขที่แล้วเช็คสิทธิ์แบบเดียวกับหน้าเว็บ รวมถึงข้อจำกัดหัวหน้าช่างภาคใต้
const findOrderForAction = async (srNumber, user, { verb }) => {
  const order = await WorkOrder.findOne({ where: { srNumber }, include: [{ model: User, as: 'technician' }] });
  if (!order) return { notFound: true };
  const isOwner = order.technicianId === user.id;
  const isSupervisor = isSupervisorRole(user.role);
  if (!isOwner && !isSupervisor) return { denied: `คุณไม่มีสิทธิ${verb}งานนี้` };
  if (isBlockedByRegion(user, order)) return { denied: REGION_DENIED_TEXT };
  return { order, isOwner, isSupervisor };
};

const startRescheduleSession = async (technician, lineUserId, replyToken) => {
  lineSession.set(lineUserId, { flow: 'reschedule', step: 'srNumber', data: {} });
  const buttons = await orderButtons(technician, RESCHEDULABLE_STATUSES);
  return replyText(replyToken,
    `เลื่อนงาน (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\n${RESCHEDULE_PROMPTS.srNumber}${pickOrderHint(buttons)}`, buttons);
};

const handleRescheduleStep = async (text, technician, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการเลื่อนงานแล้ว', menuButtons(technician));
  }

  const { step, data } = session;

  if (step === 'srNumber') {
    const found = await findOrderForAction(value, technician, { verb: 'เลื่อน' });
    if (found.notFound) {
      return replyText(replyToken, `ไม่พบงานเลขที่ ${value} กรุณาลองใหม่`, await orderButtons(technician, RESCHEDULABLE_STATUSES));
    }
    if (found.denied) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, found.denied, menuButtons(technician));
    }
    const { order } = found;
    if (!RESCHEDULABLE_STATUSES.includes(order.status)) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, `งาน ${value} มีสถานะ "${statusLabel(order.status)}" ไม่สามารถเลื่อนได้`, menuButtons(technician));
    }
    data.orderId = order.id;
    lineSession.set(lineUserId, { flow: 'reschedule', step: 'newDate', data });
    return replyText(replyToken,
      `${orderSummaryLines(order)}\nวันที่เดิม: ${formatThaiDate(order.plannedDate)}\n\n${RESCHEDULE_PROMPTS.newDate}`, datePickerButtons());
  }

  if (step === 'newDate') {
    const date = parseThaiDate(value);
    if (!date) {
      return replyText(replyToken, 'รูปแบบวันที่ไม่ถูกต้อง ลองใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026', datePickerButtons());
    }
    data.newDate = date;
    lineSession.set(lineUserId, { flow: 'reschedule', step: 'reason', data });
    return replyText(replyToken, RESCHEDULE_PROMPTS.reason, [STOP_BUTTON]);
  }

  // ขั้นตอนเหตุผล
  lineSession.clear(lineUserId);
  const order = await WorkOrder.findByPk(data.orderId);
  if (!order) {
    return replyText(replyToken, 'ไม่พบงานนี้แล้ว (อาจถูกลบไปแล้ว)', menuButtons(technician));
  }
  try {
    await rescheduleWorkOrder(order, {
      newDate: data.newDate, reason: value, changedById: technician.id, changedByName: technician.fullName, actorLabel: technician.username
    });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(technician));
  }
  return replyText(replyToken,
    `เลื่อนงาน ${order.srNumber} สำเร็จ\nวันที่ใหม่: ${formatThaiDate(data.newDate)}\nสถานะ: รอหัวหน้าอนุมัติอีกครั้ง`, menuButtons(technician));
};

const startCancelJobSession = async (technician, lineUserId, replyToken) => {
  lineSession.set(lineUserId, { flow: 'cancelJob', step: 'srNumber', data: {} });
  const buttons = await orderButtons(technician, CANCELLABLE_STATUSES);
  return replyText(replyToken,
    `ยกเลิกงาน (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\n${CANCEL_JOB_PROMPTS.srNumber}${pickOrderHint(buttons)}`, buttons);
};

const handleCancelJobStep = async (text, technician, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ออกจากขั้นตอนยกเลิกงานแล้ว', menuButtons(technician));
  }

  const { step, data } = session;

  if (step === 'srNumber') {
    const found = await findOrderForAction(value, technician, { verb: 'ยกเลิก' });
    if (found.notFound) {
      return replyText(replyToken, `ไม่พบงานเลขที่ ${value} กรุณาลองใหม่`, await orderButtons(technician, CANCELLABLE_STATUSES));
    }
    if (found.denied) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, found.denied, menuButtons(technician));
    }
    const { order, isOwner, isSupervisor } = found;
    if (!CANCELLABLE_STATUSES.includes(order.status)) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, `งาน ${value} มีสถานะ "${statusLabel(order.status)}" ไม่สามารถยกเลิกได้`, menuButtons(technician));
    }
    data.orderId = order.id;
    data.isOwner = isOwner;
    data.isSupervisor = isSupervisor;
    lineSession.set(lineUserId, { flow: 'cancelJob', step: 'reason', data });
    return replyText(replyToken, `${orderSummaryLines(order)}\n\n${CANCEL_JOB_PROMPTS.reason}`, [STOP_BUTTON]);
  }

  // ขั้นตอนเหตุผล
  lineSession.clear(lineUserId);
  const order = await WorkOrder.findByPk(data.orderId, { include: [{ model: User, as: 'technician' }] });
  if (!order) {
    return replyText(replyToken, 'ไม่พบงานนี้แล้ว (อาจถูกลบไปแล้ว)', menuButtons(technician));
  }
  try {
    await cancelWorkOrder(order, {
      cancelReason: value, cancelledById: technician.id,
      isOwnerCancelling: data.isOwner, isSupervisorCancelling: data.isSupervisor, actorLabel: technician.username
    });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(technician));
  }
  return replyText(replyToken, `ยกเลิกงาน ${order.srNumber} สำเร็จ`, menuButtons(technician));
};

const startActualSession = async (technician, lineUserId, replyToken) => {
  lineSession.set(lineUserId, { flow: 'actual', step: 'srNumber', data: {} });
  const buttons = await orderButtons(technician, ACTUAL_LOGGABLE_STATUSES);
  return replyText(replyToken,
    `บันทึกงานจริง (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\n${ACTUAL_PROMPTS.srNumber}${pickOrderHint(buttons)}`, buttons);
};

const finishActualWork = async (lineUserId, technician, data, replyToken) => {
  lineSession.clear(lineUserId);
  const order = await WorkOrder.findByPk(data.orderId);
  if (!order) {
    return replyText(replyToken, 'ไม่พบงานนี้แล้ว (อาจถูกลบไปแล้ว)', menuButtons(technician));
  }

  try {
    await logActualWork(order, {
      actualDate: data.actualDate,
      actualStartTime: data.actualStartTime,
      actualEndTime: data.actualEndTime,
      actualLocation: data.actualLocation,
      actualDescription: data.actualDescription,
      repairCompleted: data.repairCompleted,
      repairIncompleteReason: data.repairIncompleteReason,
      installationDelivered: data.installationDelivered,
      recordedById: technician.id,
      recordedByName: technician.fullName,
      actorLabel: technician.username
    });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(technician));
  }

  const statusLabel = order.status === 'completed' ? 'เสร็จสิ้น' : 'อนุมัติแล้ว (ยังไม่เสร็จ)';
  return replyText(replyToken,
    `บันทึกงานจริง ${order.srNumber} สำเร็จ\nสถานะ: ${statusLabel}\nบันทึกนี้รอหัวหน้าตรวจรับ`, menuButtons(technician));
};

const REPAIR_BUTTONS = [messageAction('เสร็จแล้ว', '1'), messageAction('ยังไม่เสร็จ', '2'), STOP_BUTTON];
const DELIVERY_BUTTONS = [messageAction('ส่งมอบแล้ว', '1'), messageAction('ยังไม่ส่งมอบ', '2'), STOP_BUTTON];

const handleActualStep = async (text, technician, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการบันทึกงานจริงแล้ว', menuButtons(technician));
  }

  const { step, data } = session;

  if (step === 'srNumber') {
    const found = await findOrderForAction(value, technician, { verb: 'บันทึก' });
    if (found.notFound) {
      return replyText(replyToken, `ไม่พบงานเลขที่ ${value} กรุณาลองใหม่`, await orderButtons(technician, ACTUAL_LOGGABLE_STATUSES));
    }
    if (found.denied) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, found.denied, menuButtons(technician));
    }
    const { order } = found;
    if (!ACTUAL_LOGGABLE_STATUSES.includes(order.status)) {
      lineSession.clear(lineUserId);
      return replyText(replyToken,
        `งาน ${value} มีสถานะ "${statusLabel(order.status)}" ไม่สามารถบันทึกงานจริงได้ (ต้องเป็น "อนุมัติแล้ว" หรือ "ค้างเกินกำหนด")`, menuButtons(technician));
    }
    data.orderId = order.id;
    data.workType = order.workType;
    data.customerLocation = order.customerLocation;
    data.plannedStartTime = order.plannedStartTime;
    data.plannedEndTime = order.plannedEndTime;
    lineSession.set(lineUserId, { flow: 'actual', step: 'actualDate', data });
    return replyText(replyToken, `${orderSummaryLines(order)}\n\n${ACTUAL_PROMPTS.actualDate}`, datePickerButtons());
  }

  // หน้าเว็บเติมเวลาตามแผนไว้ให้ก่อนและไม่บังคับกรอก ที่นี่เลยให้กดข้ามเพื่อใช้เวลาตามแผนได้
  const actualTimeButtons = () => timePickerButtons(data.plannedStartTime && data.plannedEndTime ? 'ใช้เวลาตามแผน' : 'ไม่ระบุเวลา');

  if (step === 'actualDate') {
    const date = parseThaiDate(value);
    if (!date) {
      return replyText(replyToken, 'รูปแบบวันที่ไม่ถูกต้อง ลองใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026', datePickerButtons());
    }
    data.actualDate = date;
    lineSession.set(lineUserId, { flow: 'actual', step: 'actualTime', data });
    const plannedTime = data.plannedStartTime && data.plannedEndTime
      ? `${data.plannedStartTime}-${data.plannedEndTime}` : null;
    return replyText(replyToken, plannedTime
      ? `${ACTUAL_PROMPTS.actualTime}\nเวลาตามแผน: ${plannedTime}\n(พิมพ์ ข้าม เพื่อใช้เวลาตามแผน)`
      : `${ACTUAL_PROMPTS.actualTime}\n(พิมพ์ ข้าม ถ้าไม่ระบุเวลา)`, actualTimeButtons());
  }

  if (step === 'actualTime') {
    if (isSkip(value)) {
      delete data.pendingStartTime;
      data.actualStartTime = data.plannedStartTime || '';
      data.actualEndTime = data.plannedEndTime || '';
    } else {
      const { range, reply } = readTimeInput(value, data);
      if (reply) {
        lineSession.set(lineUserId, { flow: 'actual', step: 'actualTime', data });
        return replyText(replyToken, reply.text, reply.buttons);
      }
      if (!range) {
        return replyText(replyToken, 'รูปแบบเวลาไม่ถูกต้อง กรุณาระบุ (HH:MM-HH:MM) เช่น 09:00-12:00 โดยเวลาจบต้องหลังเวลาเริ่ม', actualTimeButtons());
      }
      data.actualStartTime = range.start;
      data.actualEndTime = range.end;
    }
    lineSession.set(lineUserId, { flow: 'actual', step: 'actualLocation', data });

    // โชว์สถานที่เดิมที่มีอยู่แล้ว ให้ช่างพิมพ์ข้ามเพื่อยืนยันได้เลยโดยไม่ต้องพิมพ์ใหม่
    // แต่ถ้าสถานที่จริงต่างจากแผน ก็แก้เป็นค่าใหม่ได้
    const prompt = data.customerLocation
      ? `${ACTUAL_PROMPTS.actualLocation}\nค่าปัจจุบัน: ${data.customerLocation}\n(พิมพ์ ข้าม เพื่อใช้ค่าเดิม หรือพิมพ์สถานที่ใหม่)`
      : ACTUAL_PROMPTS.actualLocation;
    const buttons = data.customerLocation ? [messageAction('ใช้สถานที่เดิม', SKIP_TEXT), STOP_BUTTON] : [STOP_BUTTON];
    return replyText(replyToken, prompt, buttons);
  }

  if (step === 'actualLocation') {
    data.actualLocation = (isSkip(value) && data.customerLocation) ? data.customerLocation : value;
    lineSession.set(lineUserId, { flow: 'actual', step: 'actualDescription', data });
    return replyText(replyToken, ACTUAL_PROMPTS.actualDescription, [STOP_BUTTON]);
  }

  if (step === 'actualDescription') {
    data.actualDescription = value;
    if (isRepairType(data.workType)) {
      lineSession.set(lineUserId, { flow: 'actual', step: 'repairCompleted', data });
      return replyText(replyToken, ACTUAL_PROMPTS.repairCompleted, REPAIR_BUTTONS);
    }
    if (isInstallationType(data.workType)) {
      lineSession.set(lineUserId, { flow: 'actual', step: 'installationDelivered', data });
      return replyText(replyToken, ACTUAL_PROMPTS.installationDelivered, DELIVERY_BUTTONS);
    }
    return finishActualWork(lineUserId, technician, data, replyToken);
  }

  if (step === 'repairCompleted') {
    if (value === '1') {
      data.repairCompleted = true;
      return finishActualWork(lineUserId, technician, data, replyToken);
    }
    if (value === '2') {
      data.repairCompleted = false;
      lineSession.set(lineUserId, { flow: 'actual', step: 'repairIncompleteReason', data });
      return replyText(replyToken, ACTUAL_PROMPTS.repairIncompleteReason, [STOP_BUTTON]);
    }
    return replyText(replyToken, `เลือกไม่ถูกต้อง กรุณาพิมพ์ 1 หรือ 2\n\n${ACTUAL_PROMPTS.repairCompleted}`, REPAIR_BUTTONS);
  }

  if (step === 'repairIncompleteReason') {
    data.repairIncompleteReason = value;
    return finishActualWork(lineUserId, technician, data, replyToken);
  }

  // ขั้นตอนส่งมอบเครื่อง
  if (value === '1') {
    data.installationDelivered = true;
  } else if (value === '2') {
    data.installationDelivered = false;
  } else {
    return replyText(replyToken, `เลือกไม่ถูกต้อง กรุณาพิมพ์ 1 หรือ 2\n\n${ACTUAL_PROMPTS.installationDelivered}`, DELIVERY_BUTTONS);
  }
  return finishActualWork(lineUserId, technician, data, replyToken);
};

const handleApprove = async (text, approver, replyToken) => {
  if (!isSupervisorRole(approver.role)) {
    return replyText(replyToken, 'คำสั่งนี้ใช้ได้เฉพาะหัวหน้าช่าง/แอดมินเท่านั้น');
  }

  const srNumber = text.match(APPROVE_KEYWORD)[1];
  const noteMatch = text.match(/หมายเหตุ\s*:\s*(.+)/);
  const approvalNote = noteMatch ? noteMatch[1].trim() : undefined;

  const found = await findOrderForAction(srNumber, approver, { verb: 'อนุมัติ' });
  if (found.notFound) {
    return replyText(replyToken, `ไม่พบงานเลขที่ ${srNumber}`);
  }
  if (found.denied) {
    return replyText(replyToken, found.denied);
  }
  const { order } = found;
  if (order.status !== 'pending_approval') {
    return replyText(replyToken, `งาน ${srNumber} ไม่ได้อยู่ในสถานะรออนุมัติ (สถานะปัจจุบัน: ${statusLabel(order.status)})`);
  }

  // กันกรณีมีคนกดอนุมัติจากเว็บไปก่อนพร้อมกัน service จะโยน error ออกมา ต้องตอบกลับด้วย ไม่งั้นบอทเงียบไป
  try {
    await approveWorkOrder(order, {
      approvedById: approver.id, approvedByName: approver.fullName, approvalNote, actorLabel: `${approver.username} (LINE)`
    });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(approver));
  }
  return replyText(replyToken, `อนุมัติงาน ${srNumber} สำเร็จ\nลูกค้า: ${order.customerName}`, menuButtons(approver));
};

const CANCEL_CONFIRM_BUTTON = postbackAction('ไม่ใช่', 'action=cancelConfirm', 'ไม่ใช่');

// กดเลือกงานจากรายการรออนุมัติ จะแสดงรายละเอียดให้ดูก่อน แล้วต้องกดยืนยันอีกครั้งถึงจะอนุมัติ
// กันหัวหน้ากดผิดงาน ส่วนการพิมพ์อนุมัติเองยังอนุมัติทันทีเหมือนเดิม
const askApproveConfirm = async (srNumber, supervisor, replyToken) => {
  if (!isSupervisorRole(supervisor.role)) return replyText(replyToken, SUPERVISOR_ONLY_TEXT);
  const found = await findOrderForAction(srNumber, supervisor, { verb: 'อนุมัติ' });
  if (found.notFound) return replyText(replyToken, `ไม่พบงานเลขที่ ${srNumber}`, menuButtons(supervisor));
  if (found.denied) return replyText(replyToken, found.denied, menuButtons(supervisor));
  const { order } = found;
  if (order.status !== 'pending_approval') {
    return replyText(replyToken, `งาน ${srNumber} ไม่ได้อยู่ในสถานะรออนุมัติ (สถานะปัจจุบัน: ${statusLabel(order.status)})`, menuButtons(supervisor));
  }
  const time = order.plannedStartTime && order.plannedEndTime ? ` ${order.plannedStartTime}-${order.plannedEndTime}` : '';
  return replyText(replyToken,
    `${orderSummaryLines(order)}\nประเภทงาน: ${order.workType}\nวันที่: ${formatThaiDate(order.plannedDate)}${time}\n` +
    `ช่าง: ${order.technician?.fullName || '-'}\n\nยืนยันอนุมัติงานนี้?`,
    [postbackAction('✅ ยืนยันอนุมัติ', `action=approve&sr=${srNumber}`, `ยืนยันอนุมัติ ${srNumber}`), CANCEL_CONFIRM_BUTTON]);
};

// ตรวจรับบันทึกงานจริงใน LINE ใช้กฎเดียวกับหน้าเว็บ หัวหน้าภาคใต้ทำได้แค่งานภาคใต้
const VERIFY_KEYWORD = /^ตรวจรับ\s+(\S+)(?:\s+(\d+))?$/;
const REJECT_KEYWORD = /^ไม่ผ่าน\s+(\S+)(?:\s+(\d+))?$/;
const PENDING_VERIFY_LIST_LIMIT = 20;

const REJECT_PROMPTS = {
  plannedDate: 'วันที่นัดงานใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026',
  plannedTime: 'เวลา (HH:MM-HH:MM) เช่น 09:00-12:00\nหรือกดเลือกเวลาเริ่มจากปุ่มด้านล่าง',
  description: 'รายละเอียด / อาการที่แจ้ง'
};

// ลำดับในบันทึกงานจริงที่ยังไม่ได้ตรวจรับ เริ่มจากศูนย์ ตรงกับลำดับที่หน้าเว็บใช้
const pendingLogIndexes = (order) => (order.actualLog || [])
  .map((log, index) => (log.verifiedAt ? null : index))
  .filter((index) => index !== null);

const actualLogLine = (order, index) => {
  const log = order.actualLog[index];
  return `Actual #${index + 1} วันที่ ${formatThaiDate(log.actualDate)}: ${log.actualDescription}`;
};

// หางานและรายการที่จะตรวจรับ ถ้ามีหลายรายการรออยู่แต่ไม่ได้ระบุลำดับ จะให้เลือกก่อน
const findLogForVerify = async (text, keyword, supervisor, verb) => {
  if (!isSupervisorRole(supervisor.role)) return { reply: SUPERVISOR_ONLY_TEXT };

  const [, srNumber, sequence] = text.trim().match(keyword);
  const found = await findOrderForAction(srNumber, supervisor, { verb });
  if (found.notFound) return { reply: `ไม่พบงานเลขที่ ${srNumber}` };
  if (found.denied) return { reply: found.denied };

  const { order } = found;
  if (order.status === 'cancelled') return { reply: `งาน ${srNumber} ถูกยกเลิกแล้ว` };
  const pending = pendingLogIndexes(order);
  if (pending.length === 0) return { reply: `งาน ${srNumber} ไม่มีบันทึกงานจริงที่รอตรวจรับ` };

  if (sequence) {
    const index = Number(sequence) - 1;
    if (!pending.includes(index)) {
      return { reply: `Actual #${sequence} ของงาน ${srNumber} ไม่ได้รอตรวจรับ\nรายการที่รอ: ${pending.map((i) => `#${i + 1}`).join(' ')}` };
    }
    return { order, index };
  }
  if (pending.length > 1) {
    const lines = pending.map((i) => actualLogLine(order, i)).join('\n');
    return { reply: `งาน ${srNumber} มี ${pending.length} รายการรอตรวจรับ กรุณาใส่ลำดับต่อท้าย\n\n${lines}\n\nเช่น: ${verb} ${srNumber} ${pending[0] + 1}` };
  }
  return { order, index: pending[0] };
};

const SUPERVISOR_ONLY_TEXT = 'คำสั่งนี้ใช้ได้เฉพาะหัวหน้าช่าง/แอดมินเท่านั้น';

// หัวหน้าภาคใต้ใส่เงื่อนไขที่ include ทำให้ได้แค่งานของช่างภาคใต้ตั้งแต่ query
const technicianIncludeFor = (supervisor) => (isRegionRestricted(supervisor)
  ? { model: User, as: 'technician', attributes: ['fullName'], where: { region: RESTRICTED_SUPERVISOR_REGION } }
  : { model: User, as: 'technician', attributes: ['fullName'] });

// หัวข้อพร้อมจำนวน แล้วตามด้วยรายการไม่เกิน 20 บรรทัด
const listReply = (title, lines) => {
  const more = lines.length > PENDING_VERIFY_LIST_LIMIT
    ? `\n...และอีก ${lines.length - PENDING_VERIFY_LIST_LIMIT} รายการ ดูทั้งหมดในเว็บ` : '';
  const numbered = lines.slice(0, PENDING_VERIFY_LIST_LIMIT).map((line, i) => `${i + 1}. ${line}`);
  return `${title} ${lines.length} รายการ\n${numbered.join('\n')}${more}`;
};

const handlePendingVerifyList = async (supervisor, replyToken) => {
  if (!isSupervisorRole(supervisor.role)) return replyText(replyToken, SUPERVISOR_ONLY_TEXT);
  const orders = await WorkOrder.findAll({
    where: { status: { [Op.ne]: 'cancelled' } },
    include: [technicianIncludeFor(supervisor)],
    order: [['plannedDate', 'ASC']]
  });
  const pendingLogs = orders.flatMap((order) => pendingLogIndexes(order).map((index) => ({ order, index })));
  if (pendingLogs.length === 0) return replyText(replyToken, 'ไม่มีบันทึกงานจริงที่รอตรวจรับ', menuButtons(supervisor));
  const lines = pendingLogs.map(({ order, index }) =>
    `${order.srNumber} #${index + 1} ${order.customerName} (${order.technician?.fullName || '-'})`);
  const buttons = pendingLogs.map(({ order, index }) => postbackAction(
    `${order.srNumber} #${index + 1}`, `action=askVerify&sr=${order.srNumber}&n=${index + 1}`, `${order.srNumber} #${index + 1}`));
  return replyText(replyToken, `${listReply('รอตรวจรับ', lines)}\n\nกดเลือกรายการด้านล่างเพื่อตรวจรับ`, buttons);
};

// งานที่รออนุมัติแผน รวมงานที่ถูกเลื่อนแล้วกลับมารออนุมัติใหม่
const handlePendingApprovalList = async (supervisor, replyToken) => {
  if (!isSupervisorRole(supervisor.role)) return replyText(replyToken, SUPERVISOR_ONLY_TEXT);
  const orders = await WorkOrder.findAll({
    where: { status: 'pending_approval' },
    include: [technicianIncludeFor(supervisor)],
    order: [['plannedDate', 'ASC']]
  });
  if (orders.length === 0) return replyText(replyToken, 'ไม่มีงานรออนุมัติ', menuButtons(supervisor));
  const lines = orders.map((order) =>
    `${order.srNumber} ${order.workType} ${order.customerName} (${order.technician?.fullName || '-'}) ${formatThaiDate(order.plannedDate)}`);
  const buttons = orders.map((order) => postbackAction(order.srNumber, `action=askApprove&sr=${order.srNumber}`, order.srNumber));
  return replyText(replyToken, `${listReply('รออนุมัติ', lines)}\n\nกดเลือกงานด้านล่างเพื่ออนุมัติ`, buttons);
};

const handleVerify = async (text, supervisor, replyToken) => {
  const found = await findLogForVerify(text, VERIFY_KEYWORD, supervisor, 'ตรวจรับ');
  if (found.reply) return replyText(replyToken, found.reply, menuButtons(supervisor));
  const { order, index } = found;
  try {
    await verifyActualLog(order, index, {
      verifiedById: supervisor.id, verifiedByName: supervisor.fullName, actorLabel: `${supervisor.username} (LINE)`
    });
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(supervisor));
  }
  return replyText(replyToken, `ตรวจรับ ${order.srNumber} Actual #${index + 1} สำเร็จ`, menuButtons(supervisor));
};

// กดเลือกรายการจากรอตรวจรับ จะแสดงรายละเอียดก่อน แล้วต้องกดยืนยันอีกครั้งถึงจะตรวจรับ
const askVerifyConfirm = async (srNumber, sequence, supervisor, replyToken) => {
  const found = await findLogForVerify(`ตรวจรับ ${srNumber} ${sequence}`, VERIFY_KEYWORD, supervisor, 'ตรวจรับ');
  if (found.reply) return replyText(replyToken, found.reply, menuButtons(supervisor));
  const { order, index } = found;
  return replyText(replyToken,
    `${orderSummaryLines(order)}\nช่าง: ${order.technician?.fullName || '-'}\n${actualLogLine(order, index)}\n\nยืนยันตรวจรับรายการนี้?`,
    [postbackAction('✅ ยืนยันตรวจรับ', `action=verify&sr=${srNumber}&n=${index + 1}`, `ยืนยันตรวจรับ ${srNumber} #${index + 1}`),
      CANCEL_CONFIRM_BUTTON]);
};

// เริ่มขั้นตอนไม่ผ่าน ถามวันที่ เวลา และรายละเอียดทีละขั้นเหมือนหน้าต่างไม่ผ่านในเว็บ
const startRejectSession = async (text, supervisor, lineUserId, replyToken) => {
  const found = await findLogForVerify(text, REJECT_KEYWORD, supervisor, 'ไม่ผ่าน');
  if (found.reply) return replyText(replyToken, found.reply, menuButtons(supervisor));
  const { order, index } = found;
  lineSession.set(lineUserId, {
    flow: 'reject', step: 'plannedDate',
    data: { orderId: order.id, logIndex: index, plannedStartTime: order.plannedStartTime, plannedEndTime: order.plannedEndTime }
  });
  return replyText(replyToken,
    `ไม่ผ่าน (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n${orderSummaryLines(order)}\n${actualLogLine(order, index)}\n\n` +
    `ระบบจะสร้างงานใหม่ให้ช่างคนเดิม และงานนี้จะเปลี่ยนเป็นเสร็จสิ้น\n\n${REJECT_PROMPTS.plannedDate}`, datePickerButtons());
};

const handleRejectStep = async (text, supervisor, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการไม่ผ่านแล้ว บันทึกงานจริงยังรอตรวจรับเหมือนเดิม', menuButtons(supervisor));
  }

  const { step, data } = session;
  const rejectTimeButtons = () => timePickerButtons(data.plannedStartTime && data.plannedEndTime ? 'ใช้เวลาเดิม' : 'ไม่ระบุเวลา');

  if (step === 'plannedDate') {
    const date = parseThaiDate(value);
    if (!date) {
      return replyText(replyToken, 'รูปแบบวันที่ไม่ถูกต้อง ลองใหม่ (วว/ดด/ปปปป) เช่น 20/09/2026', datePickerButtons());
    }
    data.plannedDate = date;
    lineSession.set(lineUserId, { flow: 'reject', step: 'plannedTime', data });
    // ตั้งเวลาตามงานเดิมไว้ก่อน แบบเดียวกับหน้าต่างไม่ผ่านในเว็บ
    const originalTime = data.plannedStartTime && data.plannedEndTime ? `${data.plannedStartTime}-${data.plannedEndTime}` : null;
    return replyText(replyToken, originalTime
      ? `${REJECT_PROMPTS.plannedTime}\nเวลาของงานเดิม: ${originalTime}\n(พิมพ์ ข้าม เพื่อใช้เวลาเดิม)`
      : `${REJECT_PROMPTS.plannedTime}\n(พิมพ์ ข้าม ถ้าไม่ระบุเวลา)`, rejectTimeButtons());
  }

  if (step === 'plannedTime') {
    if (isSkip(value)) {
      delete data.pendingStartTime;
    } else {
      const { range, reply } = readTimeInput(value, data);
      if (reply) {
        lineSession.set(lineUserId, { flow: 'reject', step: 'plannedTime', data });
        return replyText(replyToken, reply.text, reply.buttons);
      }
      if (!range) {
        return replyText(replyToken, 'รูปแบบเวลาไม่ถูกต้อง ลองใหม่ (HH:MM-HH:MM) เช่น 09:00-12:00 หรือพิมพ์ ข้าม', rejectTimeButtons());
      }
      data.plannedStartTime = range.start;
      data.plannedEndTime = range.end;
    }
    lineSession.set(lineUserId, { flow: 'reject', step: 'description', data });
    return replyText(replyToken, REJECT_PROMPTS.description, [STOP_BUTTON]);
  }

  // ขั้นตอนรายละเอียด
  if (!value) return replyText(replyToken, REJECT_PROMPTS.description, [STOP_BUTTON]);
  lineSession.clear(lineUserId);
  const order = await WorkOrder.findByPk(data.orderId, { include: [{ model: User, as: 'technician' }] });
  if (!order) {
    return replyText(replyToken, 'ไม่พบงานนี้แล้ว (อาจถูกลบไปแล้ว)', menuButtons(supervisor));
  }
  // เช็คสิทธิ์ซ้ำตอนจบ เพราะระหว่างถามทีละขั้นอาจมีคนเปลี่ยนแปลงงานไปแล้ว
  if (isBlockedByRegion(supervisor, order)) return replyText(replyToken, REGION_DENIED_TEXT, menuButtons(supervisor));

  let followUp;
  try {
    ({ followUp } = await rejectActualLog(order, data.logIndex, {
      plannedDate: data.plannedDate, plannedStartTime: data.plannedStartTime ?? '', plannedEndTime: data.plannedEndTime ?? '',
      description: value, verifiedById: supervisor.id, verifiedByName: supervisor.fullName, actorLabel: `${supervisor.username} (LINE)`
    }));
  } catch (error) {
    return replyText(replyToken, serviceErrorText(error), menuButtons(supervisor));
  }
  const time = followUp.plannedStartTime && followUp.plannedEndTime ? `\nเวลา: ${followUp.plannedStartTime}-${followUp.plannedEndTime}` : '';
  return replyText(replyToken,
    `ไม่ผ่าน ${order.srNumber} Actual #${data.logIndex + 1}\nงาน ${order.srNumber} เปลี่ยนเป็นเสร็จสิ้น\n\n` +
    `สร้างงานใหม่ ${followUp.srNumber} สำเร็จ\nวันที่: ${formatThaiDate(followUp.plannedDate)}${time}\nสถานะ: อนุมัติแล้ว`, menuButtons(supervisor));
};

const LINE_CONTENT_URL = (messageId) => `https://api-data.line.me/v2/bot/message/${messageId}/content`;
const MAX_PHOTOS_PER_SESSION = 10;

// รูปภาพมีขนาดใหญ่กว่าข้อความที่ replyText ส่ง เลยตั้ง timeout โหลดไฟล์นานกว่า 5 วินาทีที่ใช้ตอบข้อความ
const downloadLineImage = async (messageId) => {
  const res = await fetch(LINE_CONTENT_URL(messageId), {
    headers: { Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    throw new Error(`LINE content download failed: ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
};

// แนบรูปได้ทุกงานที่ยังไม่ถูกยกเลิก เรียงงานล่าสุดก่อนเพราะมักส่งรูปของงานที่เพิ่งทำ
const photoOrderButtons = (technician) => orderButtons(technician, { [Op.ne]: 'cancelled' }, 'DESC');
const PHOTO_DONE_BUTTONS = ['จบ', STOP_BUTTON];

const startPhotoSession = async (technician, lineUserId, replyToken) => {
  lineSession.set(lineUserId, { flow: 'photo', step: 'srNumber', data: {} });
  const buttons = await photoOrderButtons(technician);
  return replyText(replyToken,
    `ส่งรูปหน้างาน (พิมพ์ "หยุด" เพื่อหยุดได้ทุกเมื่อ)\n\nพิมพ์เลขที่งานที่จะแนบรูป เช่น SR-202609-0034${pickOrderHint(buttons)}`, buttons);
};

// จัดการข้อความตัวอักษรระหว่างอยู่ใน flow ส่งรูป ทั้งขั้นหา srNumber และคำว่าจบหรือเสร็จ
// ส่วนรูปจริงจะมาเป็น event image แยกต่างหาก จัดการที่ handlePhotoImage
const handlePhotoTextStep = async (text, technician, lineUserId, replyToken, session) => {
  const value = text.trim();

  if (ABORT_KEYWORDS.includes(value)) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ยกเลิกการส่งรูปแล้ว', menuButtons(technician));
  }

  const { step, data } = session;

  if (step === 'srNumber') {
    const found = await findOrderForAction(value, technician, { verb: 'แนบรูป' });
    if (found.notFound) {
      return replyText(replyToken, `ไม่พบงานเลขที่ ${value} กรุณาลองใหม่`, await photoOrderButtons(technician));
    }
    if (found.denied) {
      lineSession.clear(lineUserId);
      return replyText(replyToken, found.denied, menuButtons(technician));
    }
    const { order } = found;
    if (order.status === 'cancelled') {
      lineSession.clear(lineUserId);
      return replyText(replyToken, `งาน ${value} ถูกยกเลิกแล้ว ไม่สามารถแนบรูปได้`, menuButtons(technician));
    }
    data.orderId = order.id;
    data.count = 0;
    lineSession.set(lineUserId, { flow: 'photo', step: 'awaitingPhoto', data });
    return replyText(replyToken, `${orderSummaryLines(order)}\n\nส่งรูปมาได้เลยครับ (ส่งได้หลายรูป พิมพ์ "จบ" เมื่อเสร็จ)`, [STOP_BUTTON]);
  }

  // ขั้นตอนรอรับรูป แต่ได้ข้อความแทนรูปภาพ
  if (value === 'จบ' || value === 'เสร็จ') {
    lineSession.clear(lineUserId);
    return replyText(replyToken, data.count > 0
      ? `แนบรูปสำเร็จ ${data.count} รูป`
      : 'ยังไม่ได้แนบรูปเลยครับ ส่งรูปมาได้เลย หรือพิมพ์ "หยุด" เพื่อยกเลิก', menuButtons(technician));
  }
  return replyText(replyToken, 'ส่งรูปภาพมาได้เลยครับ หรือพิมพ์ "จบ" เมื่อเสร็จ', PHOTO_DONE_BUTTONS);
};

// จัดการข้อความรูปภาพที่เข้ามาตอนอยู่ขั้น awaitingPhoto จงใจไม่เคลียร์ session ถ้า error
// เพราะไม่อยากให้ช่างต้องพิมพ์เลขที่งานใหม่แค่เพราะโหลดหรือเซฟรูปพลาดครั้งเดียว
const handlePhotoImage = async (messageId, technician, lineUserId, replyToken, session) => {
  const { data } = session;

  let buffer;
  try {
    buffer = await downloadLineImage(messageId);
  } catch (error) {
    logger.error(`LINE image download error: ${error.message}`);
    return replyText(replyToken, 'โหลดรูปจาก LINE ไม่สำเร็จ ลองส่งใหม่อีกครั้ง');
  }

  // session เก็บแค่ orderId ข้าม request ไม่ใช่ instance ของ Sequelize ที่ยังใช้งานได้
  // เลยต้องดึงข้อมูล order ใหม่ทุกครั้งที่รับรูป
  const order = await WorkOrder.findByPk(data.orderId);
  if (!order) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, 'ไม่พบงานนี้แล้ว (อาจถูกลบไปแล้ว)');
  }

  try {
    const url = await saveCompressedPhoto(order.id, buffer);
    await addPhotos(order, [url], technician.username);
  } catch (error) {
    logger.error(`LINE photo save error: ${error.message}`);
    return replyText(replyToken, 'บันทึกรูปไม่สำเร็จ ลองส่งใหม่อีกครั้ง');
  }

  data.count += 1;
  if (data.count >= MAX_PHOTOS_PER_SESSION) {
    lineSession.clear(lineUserId);
    return replyText(replyToken, `แนบรูปสำเร็จ ${data.count} รูป (ครบจำนวนสูงสุดต่อครั้งแล้ว)`, menuButtons(technician));
  }
  lineSession.set(lineUserId, { flow: 'photo', step: 'awaitingPhoto', data });
  return replyText(replyToken, `รับรูปแล้ว (${data.count}) ส่งต่อได้อีก หรือพิมพ์ "จบ"`, PHOTO_DONE_BUTTONS);
};

// จัดการข้อความตัวอักษร ทั้งที่ช่างพิมพ์เอง และที่แปลงมาจากปฏิทินหรือนาฬิกาของ LINE
const handleTextMessage = async (text, lineUserId, replyToken) => {
  if (text === 'login') {
    logger.info(`LINE webhook: starting login session for lineUserId=${lineUserId}`);
    return startLoginSession(lineUserId, replyToken);
  }

  if (/^login\s+\S+\s+\S+/i.test(text)) {
    return handleLinkAccount(text, lineUserId, replyToken);
  }

  const loginSession = lineSession.get(lineUserId);
  if (loginSession && loginSession.flow === 'login') {
    logger.info(`LINE webhook: handling login step "${loginSession.step}" for lineUserId=${lineUserId}`);
    return handleLoginStep(text, lineUserId, replyToken, loginSession);
  }

  const technician = await User.findOne({ where: { lineUserId } });
  if (!technician) {
    logger.info(`LINE webhook: no technician linked to lineUserId=${lineUserId}`);
    return replyText(replyToken, LINK_HELP_TEXT);
  }

  const session = lineSession.get(lineUserId);
  if (session && session.flow === 'addJob') {
    logger.info(`LINE webhook: handling add-job step "${session.step}" from ${technician.username}`);
    return handleAddJobStep(text, technician, lineUserId, replyToken, session);
  }
  if (session && session.flow === 'reschedule') {
    logger.info(`LINE webhook: handling reschedule step "${session.step}" from ${technician.username}`);
    return handleRescheduleStep(text, technician, lineUserId, replyToken, session);
  }
  if (session && session.flow === 'cancelJob') {
    logger.info(`LINE webhook: handling cancel-job step "${session.step}" from ${technician.username}`);
    return handleCancelJobStep(text, technician, lineUserId, replyToken, session);
  }
  if (session && session.flow === 'actual') {
    logger.info(`LINE webhook: handling actual-work step "${session.step}" from ${technician.username}`);
    return handleActualStep(text, technician, lineUserId, replyToken, session);
  }
  if (session && session.flow === 'photo') {
    logger.info(`LINE webhook: handling photo-attach step "${session.step}" from ${technician.username}`);
    return handlePhotoTextStep(text, technician, lineUserId, replyToken, session);
  }
  if (session && session.flow === 'reject') {
    logger.info(`LINE webhook: handling reject step "${session.step}" from ${technician.username}`);
    return handleRejectStep(text, technician, lineUserId, replyToken, session);
  }

  if (text === 'เพิ่มงาน') {
    logger.info(`LINE webhook: starting add-job session for ${technician.username}`);
    return startAddJobSession(lineUserId, replyToken);
  }
  if (text === 'เลื่อนงาน') {
    logger.info(`LINE webhook: starting reschedule session for ${technician.username}`);
    return startRescheduleSession(technician, lineUserId, replyToken);
  }
  if (text === 'ยกเลิกงาน') {
    logger.info(`LINE webhook: starting cancel-job session for ${technician.username}`);
    return startCancelJobSession(technician, lineUserId, replyToken);
  }
  if (text === 'บันทึกงานจริง') {
    logger.info(`LINE webhook: starting actual-work session for ${technician.username}`);
    return startActualSession(technician, lineUserId, replyToken);
  }
  if (text === 'ส่งรูป') {
    logger.info(`LINE webhook: starting photo-attach session for ${technician.username}`);
    return startPhotoSession(technician, lineUserId, replyToken);
  }
  if (isAddJobMessage(text)) {
    logger.info(`LINE webhook: handling one-shot add-job message from ${technician.username}`);
    return handleAddJob(text, technician, replyToken);
  }
  if (text === 'รออนุมัติ') {
    logger.info(`LINE webhook: listing pending approval for ${technician.username}`);
    return handlePendingApprovalList(technician, replyToken);
  }
  if (text === 'รอตรวจรับ') {
    logger.info(`LINE webhook: listing pending verification for ${technician.username}`);
    return handlePendingVerifyList(technician, replyToken);
  }
  if (VERIFY_KEYWORD.test(text)) {
    logger.info(`LINE webhook: handling verify message from ${technician.username}`);
    return handleVerify(text, technician, replyToken);
  }
  if (REJECT_KEYWORD.test(text)) {
    logger.info(`LINE webhook: starting reject session for ${technician.username}`);
    return startRejectSession(text, technician, lineUserId, replyToken);
  }
  if (isApproveMessage(text)) {
    logger.info(`LINE webhook: handling approve message from ${technician.username}`);
    return handleApprove(text, technician, replyToken);
  }

  logger.info(`LINE webhook: message from ${technician.username} did not match add-job format, sending help text`);
  const roleHelp = isSupervisorRole(technician.role) ? `\n\n${APPROVE_HELP_TEXT}` : '';
  return replyText(replyToken, `${HELP_TEXT}${roleHelp}\n\n${LOGIN_SWITCH_TEXT}`, menuButtons(technician));
};

// แปลงวันที่จากปฏิทินของ LINE ซึ่งเป็น ปปปป-ดด-วว ให้เป็น วว/ดด/ปปปป แบบที่ช่างพิมพ์
const pickerValueToText = (params) => {
  if (params?.date) {
    const [year, month, day] = params.date.split('-');
    return `${day}/${month}/${year}`;
  }
  return params?.time || null;
};

// ปุ่มที่ส่งข้อมูลกลับมาโดยตรง มีทั้งปฏิทินและนาฬิกา กับปุ่มยืนยันของหัวหน้า
const handlePostback = async (event) => {
  const lineUserId = event.source.userId;
  const { replyToken } = event;
  const params = new URLSearchParams(event.postback.data);
  logger.info(`LINE webhook postback: data=${event.postback.data} params=${JSON.stringify(event.postback.params || {})}`);

  if (params.has('pick')) {
    const text = pickerValueToText(event.postback.params);
    if (text) return handleTextMessage(text, lineUserId, replyToken);
    return undefined;
  }

  const user = await User.findOne({ where: { lineUserId } });
  if (!user) return replyText(replyToken, LINK_HELP_TEXT);

  const srNumber = params.get('sr');
  const sequence = params.get('n');
  switch (params.get('action')) {
    case 'askApprove': return askApproveConfirm(srNumber, user, replyToken);
    case 'approve': return handleApprove(`อนุมัติ ${srNumber}`, user, replyToken);
    case 'askVerify': return askVerifyConfirm(srNumber, sequence, user, replyToken);
    case 'verify': return handleVerify(`ตรวจรับ ${srNumber} ${sequence}`, user, replyToken);
    case 'cancelConfirm': return replyText(replyToken, 'ยกเลิกแล้ว', menuButtons(user));
    default: return undefined;
  }
};

router.post('/webhook', async (req, res) => {
  if (!verifySignature(req)) {
    logger.warn(`LINE webhook: invalid signature (hasHeader=${!!req.headers['x-line-signature']}, hasRawBody=${!!req.rawBody})`);
    return res.status(401).send('Invalid signature');
  }

  const events = req.body.events || [];
  logger.info(`LINE webhook: received ${events.length} event(s)`);
  for (const event of events) {
    try {
      logger.info(`LINE webhook event: type=${event.type} messageType=${event.message?.type} text=${JSON.stringify(event.message?.text)}`);
      if (event.type === 'postback') {
        await handlePostback(event);
        continue;
      }
      if (event.type !== 'message') continue;
      const messageType = event.message.type;
      if (messageType !== 'text' && messageType !== 'image') continue;

      const lineUserId = event.source.userId;
      const { replyToken } = event;

      if (messageType === 'image') {
        const imageTechnician = await User.findOne({ where: { lineUserId } });
        if (!imageTechnician) {
          await replyText(replyToken, LINK_HELP_TEXT);
          continue;
        }
        const photoSession = lineSession.get(lineUserId);
        if (photoSession && photoSession.flow === 'photo' && photoSession.step === 'awaitingPhoto') {
          logger.info(`LINE webhook: handling photo image from ${imageTechnician.username}`);
          await handlePhotoImage(event.message.id, imageTechnician, lineUserId, replyToken, photoSession);
        } else {
          await replyText(replyToken, 'พิมพ์ "ส่งรูป" ก่อน แล้วระบุเลขที่งาน ถึงจะแนบรูปได้ครับ');
        }
        continue;
      }

      await handleTextMessage(event.message.text.trim(), lineUserId, replyToken);
    } catch (error) {
      logger.error(`LINE webhook event error: ${error.message}\n${error.stack}`);
    }
  }

  res.status(200).send('OK');
});

module.exports = router;
