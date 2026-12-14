import { Router } from 'express';
import { getPool } from '../config/database.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.middleware.js';
import { sendError, sendSuccess } from '../utils/response.js';

const router = Router();

async function registrationIsOpen(pool) {
  const [rows] = await pool.query("SELECT setting_value FROM app_settings WHERE setting_key = 'visit_registration_open'");
  return rows[0]?.setting_value === '1';
}

// Public: fetch current form availability; optionally fetch published visit categories.
router.get('/status', async (req, res, next) => {
  try {
    const pool = getPool();
    return sendSuccess(res, { open: await registrationIsOpen(pool) });
  } catch (error) { next(error); }
});

// Public: submit a visit request.
router.post('/', async (req, res, next) => {
  try {
    const { name, email, phone, institute, date } = req.body || {};
    if (![name, email, phone, institute, date].every((value) => typeof value === 'string' && value.trim())) {
      return sendError(res, 'Name, email, phone, institute and date are required.', 422);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return sendError(res, 'Please provide a valid email address.', 422);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return sendError(res, 'Please provide a valid visit date.', 422);
    const pool = getPool();
    if (!(await registrationIsOpen(pool))) return sendError(res, 'Visit registration is currently closed.', 403);
    const [result] = await pool.query(
      'INSERT INTO visit_registrations (name, email, phone, institute, visit_date) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), phone.trim(), institute.trim(), date]
    );
    return sendSuccess(res, { id: result.insertId }, 'Visit registration submitted successfully.', 201);
  } catch (error) { next(error); }
});

// Admin: list submissions.
router.get('/', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const [rows] = await getPool().query('SELECT id, name, email, phone, institute, visit_date AS date, created_at FROM visit_registrations ORDER BY created_at DESC');
    return sendSuccess(res, rows);
  } catch (error) { next(error); }
});

// Admin: open/close the public form.
router.put('/status', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    if (typeof req.body?.open !== 'boolean') return sendError(res, 'The open field must be true or false.', 422);
    const pool = getPool();
    await pool.query("UPDATE app_settings SET setting_value = ? WHERE setting_key = 'visit_registration_open'", [req.body.open ? '1' : '0']);
    return sendSuccess(res, { open: req.body.open }, `Visit registration ${req.body.open ? 'opened' : 'closed'}.`);
  } catch (error) { next(error); }
});

export default router;
