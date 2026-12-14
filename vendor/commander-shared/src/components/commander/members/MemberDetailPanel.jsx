/**
 * Member Detail Panel - Full member profile view with PIN-protected edit
 * NO EMOJIS (per /no-emoji-commander)
 * 
 * Features:
 * - Full profile display (name, email, phone, address, DOB, ID)
 * - Expanded edit form with all fields
 * - PIN-protected save (floor, manager, dualrate, owner)
 * - Audit trail: last_edited_by + last_edited_at
 * - Bottom section: Club Status, Available Time, Comps Available
 */
import { useState, useRef, useEffect } from 'react';
import {
    X, User, Mail, Phone, MapPin, Calendar, CreditCard,
    Clock, FileText, Edit2, Shield, Printer,
    DollarSign, AlertTriangle, Lock, Delete
} from 'lucide-react';
import MemberCard from './MemberCard';
import { commanderFetch } from '../../../lib/commander/commanderFetch';
import { getVenueId } from '../../../lib/commander/clientAuth';

const TIER_COLORS = { daily: '#3B82F6', weekly: '#22D3EE', monthly: '#10B981', yearly: '#5AA9FF' };
const TIER_LABELS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
const STATUS_COLORS = { active: '#31A24C', suspended: '#EF4444', expired: '#9FB3C8', banned: '#DC2626', self_excluded: '#DC2626' };

const RESTRICTED_MEMBER_STATUSES = ['banned', 'suspended', 'self_excluded'];
const CASHIER_VIEW_ROLES = ['owner', 'manager', 'admin', 'gm', 'dualrate', 'floor', 'cashier'];
const MANAGER_ROLES = ['owner', 'manager', 'admin'];
const MANAGER_ONLY_BALANCE_FIELDS = [
    'time_balance_minutes',
    'comp_balance',
    'comp_lifetime_earned',
    'comp_lifetime_redeemed',
];
const PIN_LENGTH = 4;
const PIN_DIGITS_REGEX = /^\d{4}$/;
const PIN_REQUIRED_MESSAGE = 'Enter Your 4-Digit Staff PIN';
const PIN_SERVER_ERROR_MESSAGE = 'Server Error Checking PIN. Try Again.';
const PIN_RATE_LIMIT_FALLBACK = 'Too Many Attempts. Try Again Shortly.';

function sanitizePinDigits(raw) {
    return String(raw ?? '').replace(/\D/g, '').slice(0, PIN_LENGTH);
}

function isValidFourDigitPin(pin) {
    return typeof pin === 'string' && PIN_DIGITS_REGEX.test(pin);
}

function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function apiData(json) {
    return isPlainObject(json) && isPlainObject(json.data) ? json.data : {};
}

function extractError(json, fallback) {
    if (!isPlainObject(json)) return fallback;
    if (typeof json.error === 'string' && json.error.trim()) return json.error.trim();
    if (isPlainObject(json.error) && typeof json.error.message === 'string' && json.error.message.trim()) {
        return json.error.message.trim();
    }
    if (typeof json.message === 'string' && json.message.trim()) return json.message.trim();
    return fallback;
}

function requiresManagerPinForEdit(member, form) {
    if (!isPlainObject(form)) return false;
    const existingTier = String(member?.membership_tier || 'daily').trim().toLowerCase();
    const nextTier = String(form.membership_tier || 'daily').trim().toLowerCase();
    if (nextTier !== existingTier) return true;

    const existingStatus = String(member?.membership_status || 'active').trim().toLowerCase();
    const nextStatus = String(form.membership_status || 'active').trim().toLowerCase();
    if (
        nextStatus !== existingStatus
        && (RESTRICTED_MEMBER_STATUSES.includes(nextStatus) || RESTRICTED_MEMBER_STATUSES.includes(existingStatus))
    ) {
        return true;
    }

    for (const field of MANAGER_ONLY_BALANCE_FIELDS) {
        if (form[field] !== undefined && form[field] !== member?.[field]) {
            return true;
        }
    }

    return false;
}

function classifyMemberPinResponse(status, pinJson) {
    if (status >= 500) {
        return {
            ok: false,
            kind: 'server_error',
            preservePin: true,
            error: PIN_SERVER_ERROR_MESSAGE,
        };
    }

    if (status === 429) {
        return {
            ok: false,
            kind: 'rate_limited',
            preservePin: true,
            error: extractError(pinJson, PIN_RATE_LIMIT_FALLBACK),
        };
    }

    if (status < 200 || status >= 300 || !pinJson?.success) {
        return {
            ok: false,
            kind: 'http_error',
            preservePin: false,
            error: extractError(pinJson, `PIN Verification Failed (${status})`),
        };
    }

    const pinData = apiData(pinJson);
    if (!pinData.valid) {
        return {
            ok: false,
            kind: 'invalid_pin',
            preservePin: false,
            error: extractError(pinJson, 'Invalid PIN'),
        };
    }

    return {
        ok: true,
        kind: 'valid',
        preservePin: false,
        pinData,
    };
}

const US_STATES = [
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA',
    'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
    'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT',
    'VA', 'WA', 'WV', 'WI', 'WY', 'DC'
];

export default function MemberDetailPanel({ member, venueName, onClose, onUpdate }) {
    const [editing, setEditing] = useState(false);
    const [editForm, setEditForm] = useState({});
    const [saving, setSaving] = useState(false);
    const [showCard, setShowCard] = useState(false);

    // PIN verification
    const [showPinModal, setShowPinModal] = useState(false);
    const [pinValue, setPinValue] = useState('');
    const [pinError, setPinError] = useState('');
    const [pinLoading, setPinLoading] = useState(false);
    const pinInputRef = useRef(null);
    const verifyPinAndSaveRef = useRef(null);

    // Reset transient edit/PIN state when switching members
    useEffect(() => {
        setEditing(false);
        setShowPinModal(false);
        setPinValue('');
        setPinError('');
        setPinLoading(false);
    }, [member?.id]);

    // Hardware keyboard support while the 4-digit Staff PIN modal is open
    // (seamlessly works alongside the on-screen touch 0-9 keypad).
    useEffect(() => {
        if (!showPinModal || typeof window === 'undefined') return undefined;
        const onPinModalKeyDown = (e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.key === 'Escape') {
                if (!pinLoading) {
                    e.preventDefault();
                    setShowPinModal(false);
                    setPinValue('');
                    setPinError('');
                }
                return;
            }
            // When focus is inside the PIN <input>, let native input onChange/onKeyDown handle typing.
            if (pinInputRef.current && e.target === pinInputRef.current) return;
            if (pinLoading) return;
            if (/^\d$/.test(e.key)) {
                e.preventDefault();
                setPinValue((prev) => sanitizePinDigits(`${prev}${e.key}`));
                setPinError('');
            } else if (e.key === 'Backspace') {
                e.preventDefault();
                setPinValue((prev) => prev.slice(0, -1));
                setPinError('');
            } else if (e.key === 'Enter') {
                e.preventDefault();
                verifyPinAndSaveRef.current?.();
            }
        };
        window.addEventListener('keydown', onPinModalKeyDown);
        return () => window.removeEventListener('keydown', onPinModalKeyDown);
    }, [showPinModal, pinLoading]);

    if (!member) return null;

    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(member.qr_code)}&bgcolor=ffffff&color=000000`;

    const startEdit = () => {
        const addr = member.address || {};
        setEditForm({
            first_name: member.first_name || '',
            last_name: member.last_name || '',
            email: member.email || '',
            phone: member.phone || '',
            date_of_birth: member.date_of_birth || '',
            id_type: member.id_type || 'drivers_license',
            id_number: member.id_number || '',
            id_state: member.id_state || '',
            id_expiry: member.id_expiry || '',
            address_street: addr.street || '',
            address_city: addr.city || '',
            address_state: addr.state || '',
            address_zip: addr.zip || '',
            membership_tier: member.membership_tier || 'daily',
            membership_status: member.membership_status || 'active',
            notes: member.notes || '',
        });
        setEditing(true);
    };

    const managerPinRequired = requiresManagerPinForEdit(member, editForm);

    // Trigger save flow - show PIN modal
    const requestSave = () => {
        setPinValue('');
        setPinError('');
        setShowPinModal(true);
        setTimeout(() => pinInputRef.current?.focus(), 100);
    };

    // Verify PIN and save
    const verifyPinAndSave = async () => {
        if (pinLoading) return;
        if (!isValidFourDigitPin(pinValue) || pinValue.length !== 4) {
            setPinError('Enter Your 4-Digit Staff PIN');
            return;
        }
        setPinLoading(true);
        setSaving(true);
        setPinError('');

        try {
            const venueId = member.venue_id || getVenueId();

            const pinRes = await commanderFetch('/api/commander/staff/verify-pin', {
                method: 'POST',
                body: JSON.stringify({ venue_id: venueId, pin_code: pinValue, purpose: 'override' }),
            });
            const pinJson = await pinRes.json().catch(() => null);

            const pinCheck = classifyMemberPinResponse(pinRes.status, pinJson);
            if (!pinCheck.ok) {
                if (!pinCheck.preservePin) setPinValue('');
                setPinError(pinCheck.error);
                return;
            }

            const pinData = pinCheck.pinData;

            // Enforce MANAGER_ROLES for tier/status/balance changes and CASHIER_VIEW_ROLES for standard desk edits
            const staffRole = String(pinData.staff?.role || '').toLowerCase();
            const allowedRoles = managerPinRequired ? MANAGER_ROLES : CASHIER_VIEW_ROLES;
            if (!allowedRoles.includes(staffRole)) {
                setPinValue('');
                setPinError(
                    managerPinRequired
                        ? 'Insufficient Permissions - Manager Role Required For Restricted Changes'
                        : 'Insufficient Permissions - Authorized Desk Role Required',
                );
                return;
            }

            const editorName = pinData.staff?.display_name || 'Staff';
            const editorStaffId = pinData.staff?.id;

            // Build update payload
            const payload = { ...editForm };
            // Restructure address into JSON object
            payload.address = {
                street: editForm.address_street || '',
                city: editForm.address_city || '',
                state: editForm.address_state || '',
                zip: editForm.address_zip || '',
            };
            delete payload.address_street;
            delete payload.address_city;
            delete payload.address_state;
            delete payload.address_zip;

            // Audit trail & signed override session
            payload.last_edited_by = editorName;
            payload.last_edited_by_staff_id = editorStaffId;
            payload.last_edited_at = new Date().toISOString();
            payload.override_staff_session = pinData.staff?.sig ? pinData.staff : undefined;

            const putHeaders = { 'Content-Type': 'application/json' };
            if (pinData.staff?.sig) {
                putHeaders['x-staff-override'] = JSON.stringify(pinData.staff);
            }

            const res = await commanderFetch(`/api/commander/members/${encodeURIComponent(member.id)}`, {
                method: 'PUT',
                headers: putHeaders,
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data?.success) {
                setPinError(extractError(data, `Failed To Update Member (${res.status})`));
                return;
            }
            const updated = apiData(data).member;
            if (updated && onUpdate) onUpdate(updated);
            setPinValue('');
            setEditing(false);
            setShowPinModal(false);
        } catch (err) {
            console.warn('Update error:', err);
            setPinError(err?.message || 'Unable To Save Changes. Please Try Again.');
        } finally {
            setPinLoading(false);
            setSaving(false);
        }
    };
    verifyPinAndSaveRef.current = verifyPinAndSave;

    const handlePinDigitPress = (digit) => {
        if (pinLoading) return;
        setPinValue((prev) => sanitizePinDigits(`${prev}${digit}`));
        setPinError('');
    };

    const handlePinBackspace = () => {
        if (pinLoading) return;
        setPinValue((prev) => prev.slice(0, -1));
        setPinError('');
    };

    const handlePinClear = () => {
        if (pinLoading) return;
        setPinValue('');
        setPinError('');
    };

    const formatTime = (minutes) => {
        if (!minutes && minutes !== 0) return '--';
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return h > 0 ? `${h}h ${m}m` : `${m}m`;
    };

    const formatCurrency = (amount) => {
        if (!amount && amount !== 0) return '$0.00';
        return `$${Number(amount).toFixed(2)}`;
    };

    const addr = member.address || {};
    const fullAddress = [addr.street, addr.city, addr.state, addr.zip].filter(Boolean).join(', ');

    // Input field component for edit form
    const Field = ({ label, children }) => (
        <div>
            <label className="block text-xs text-[#BDD0E2] mb-1 font-medium">{label}</label>
            {children}
        </div>
    );

    const inputClass = "w-full px-3 py-2 bg-[#132A42] border border-[#5A7590] rounded-lg text-[#F2F7FF] text-sm focus:border-[#1981EC] focus:outline-none";
    const selectClass = inputClass;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/60" onClick={onClose} />
            <div className="relative bg-[#0A1829] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto border border-[#445E77] shadow-2xl">
                {/* Header */}
                <div className="sticky top-0 bg-[#0A1829] border-b border-[#445E77] p-4 flex items-center justify-between z-10">
                    <h2 className="text-lg font-bold text-[#F2F7FF]">Member Profile</h2>
                    <div className="flex items-center gap-2">
                        {!editing && <button onClick={startEdit} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#132A42] hover:bg-[#1B3753] rounded-lg text-sm text-[#BDD0E2] transition-colors"><Edit2 className="w-3.5 h-3.5" /> Edit</button>}
                        <button onClick={onClose} className="p-2 hover:bg-[#132A42] rounded-lg"><X className="w-5 h-5 text-[#BDD0E2]" /></button>
                    </div>
                </div>

                <div className="p-4 space-y-4">
                    {/* Profile Header */}
                    <div className="text-center">
                        <div className="w-20 h-20 bg-[#132A42] rounded-full flex items-center justify-center mx-auto mb-3 overflow-hidden">
                            {member.photo_url ? <img src={member.photo_url} alt="" className="w-20 h-20 rounded-full object-cover" /> : <User className="w-10 h-10 text-[#BDD0E2]" />}
                        </div>
                        <h3 className="text-xl font-bold text-[#F2F7FF]">{member.first_name} {member.last_name}</h3>
                        <p className="text-sm font-mono text-[#86DAFF]">{member.member_number}</p>
                        <div className="flex items-center justify-center gap-2 mt-2">
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: (TIER_COLORS[member.membership_tier] || '#BDD0E2') + '20', color: TIER_COLORS[member.membership_tier] || '#BDD0E2' }}>{(TIER_LABELS[member.membership_tier] || member.membership_tier || '-').toUpperCase()}</span>
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: (STATUS_COLORS[member.membership_status] || '#9FB3C8') + '20', color: STATUS_COLORS[member.membership_status] }}>{member.membership_status?.toUpperCase()}</span>
                        </div>
                    </div>

                    {/* Stats */}
                    <div className="grid grid-cols-3 gap-2">
                        <div className="bg-[#040D18] rounded-lg p-3 text-center">
                            <div className="text-lg font-bold text-[#F2F7FF]">{member.total_visits || 0}</div>
                            <div className="text-xs text-[#9FB3C8]">Visits</div>
                        </div>
                        <div className="bg-[#040D18] rounded-lg p-3 text-center">
                            <div className="text-lg font-bold text-[#F2F7FF]">{Number(member.total_hours_played || 0).toFixed(0)}h</div>
                            <div className="text-xs text-[#9FB3C8]">Hours</div>
                        </div>
                        <div className="bg-[#040D18] rounded-lg p-3 text-center">
                            <div className="text-lg font-bold text-[#F2F7FF]">{member.last_visit ? new Date(member.last_visit).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '--'}</div>
                            <div className="text-xs text-[#9FB3C8]">Last Visit</div>
                        </div>
                    </div>

                    {/* Edit Mode */}
                    {editing ? (
                        <div className="space-y-4">
                            {/* Personal Info Section */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">Personal Information</h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="First Name">
                                        <input type="text" value={editForm.first_name} onChange={e => setEditForm(p => ({ ...p, first_name: e.target.value }))} className={inputClass} />
                                    </Field>
                                    <Field label="Last Name">
                                        <input type="text" value={editForm.last_name} onChange={e => setEditForm(p => ({ ...p, last_name: e.target.value }))} className={inputClass} />
                                    </Field>
                                </div>
                                <Field label="Date of Birth">
                                    <input type="date" value={editForm.date_of_birth} onChange={e => setEditForm(p => ({ ...p, date_of_birth: e.target.value }))} className={inputClass} />
                                </Field>
                            </div>

                            {/* Contact Section */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">Contact</h4>
                                <Field label="Email">
                                    <input type="email" value={editForm.email} onChange={e => setEditForm(p => ({ ...p, email: e.target.value }))} className={inputClass} placeholder="email@example.com" />
                                </Field>
                                <Field label="Phone">
                                    <input type="tel" value={editForm.phone} onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))} className={inputClass} placeholder="(555) 555-5555" />
                                </Field>
                            </div>

                            {/* Address Section */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">Address</h4>
                                <Field label="Street">
                                    <input type="text" value={editForm.address_street} onChange={e => setEditForm(p => ({ ...p, address_street: e.target.value }))} className={inputClass} placeholder="123 Main St" />
                                </Field>
                                <div className="grid grid-cols-6 gap-3">
                                    <div className="col-span-3">
                                        <Field label="City">
                                            <input type="text" value={editForm.address_city} onChange={e => setEditForm(p => ({ ...p, address_city: e.target.value }))} className={inputClass} />
                                        </Field>
                                    </div>
                                    <div className="col-span-1">
                                        <Field label="State">
                                            <select value={editForm.address_state} onChange={e => setEditForm(p => ({ ...p, address_state: e.target.value }))} className={selectClass}>
                                                <option value="">--</option>
                                                {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                                            </select>
                                        </Field>
                                    </div>
                                    <div className="col-span-2">
                                        <Field label="ZIP">
                                            <input type="text" value={editForm.address_zip} onChange={e => setEditForm(p => ({ ...p, address_zip: e.target.value }))} className={inputClass} placeholder="75001" />
                                        </Field>
                                    </div>
                                </div>
                            </div>

                            {/* ID Section */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">ID Information</h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="ID Type">
                                        <select value={editForm.id_type} onChange={e => setEditForm(p => ({ ...p, id_type: e.target.value }))} className={selectClass}>
                                            <option value="drivers_license">Driver's License</option>
                                            <option value="state_id">State ID</option>
                                            <option value="passport">Passport</option>
                                            <option value="military_id">Military ID</option>
                                        </select>
                                    </Field>
                                    <Field label="ID Number">
                                        <input type="text" value={editForm.id_number} onChange={e => setEditForm(p => ({ ...p, id_number: e.target.value }))} className={inputClass} />
                                    </Field>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="Issuing State">
                                        <select value={editForm.id_state} onChange={e => setEditForm(p => ({ ...p, id_state: e.target.value }))} className={selectClass}>
                                            <option value="">--</option>
                                            {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                                        </select>
                                    </Field>
                                    <Field label="Expiry">
                                        <input type="date" value={editForm.id_expiry} onChange={e => setEditForm(p => ({ ...p, id_expiry: e.target.value }))} className={inputClass} />
                                    </Field>
                                </div>
                            </div>

                            {/* Membership Section */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">Membership</h4>
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="Tier">
                                        <select value={editForm.membership_tier} onChange={e => setEditForm(p => ({ ...p, membership_tier: e.target.value }))} className={selectClass}>
                                            <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                                        </select>
                                    </Field>
                                    <Field label="Status">
                                        <select value={editForm.membership_status} onChange={e => setEditForm(p => ({ ...p, membership_status: e.target.value }))} className={selectClass}>
                                            <option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option><option value="banned">Banned</option>
                                        </select>
                                    </Field>
                                </div>
                            </div>

                            {/* Notes */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-3">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider">Notes</h4>
                                <textarea value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} className={inputClass + " resize-none"} rows={3} placeholder="Internal notes about this member..." />
                            </div>

                            {/* Save / Cancel */}
                            <div className="flex gap-2">
                                <button onClick={() => setEditing(false)} className="flex-1 py-2.5 bg-[#132A42] text-[#BDD0E2] rounded-lg text-sm font-medium hover:bg-[#1B3753] transition-colors">Cancel</button>
                                <button onClick={requestSave} disabled={saving} className="flex-1 py-2.5 bg-[#0C55C0] text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#0A4AA8] transition-colors">
                                    <Lock className="w-3.5 h-3.5" /> Save with PIN
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Contact Info */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-2.5 text-sm">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider mb-2">Contact Information</h4>
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><Mail className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">{member.email || 'No email on file'}</span></div>
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><Phone className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">{member.phone || 'No phone on file'}</span></div>
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><MapPin className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">{fullAddress || 'No address on file'}</span></div>
                            </div>

                            {/* Personal Info */}
                            <div className="bg-[#040D18] rounded-xl p-4 space-y-2.5 text-sm">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider mb-2">Personal Details</h4>
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><Calendar className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">{member.date_of_birth ? new Date(member.date_of_birth + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'No DOB on file'}</span></div>
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><CreditCard className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">{member.id_number ? `${(member.id_type || 'ID').replace('_', ' ')} - ${member.id_number}${member.id_state ? ` (${member.id_state})` : ''}` : 'No ID on file'}</span></div>
                                {member.notes && <div className="flex items-start gap-3 text-[#BDD0E2]"><FileText className="w-4 h-4 flex-shrink-0 mt-0.5" /><span className="text-[#F2F7FF]">{member.notes}</span></div>}
                                <div className="flex items-center gap-3 text-[#BDD0E2]"><Clock className="w-4 h-4 flex-shrink-0" /><span className="text-[#F2F7FF]">Joined {new Date(member.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span></div>
                            </div>

                            {/* ── BOTTOM SECTION: Club Status, Time, Comps ── */}
                            <div className="bg-[#040D18] rounded-xl p-4">
                                <h4 className="text-xs font-bold text-[#9FB3C8] uppercase tracking-wider mb-3">Account Status</h4>
                                <div className="grid grid-cols-3 gap-2">
                                    {/* Club Status */}
                                    <button
                                        onClick={() => window.location.href = `/commander/cashier?action=membership&member=${encodeURIComponent((member.first_name + ' ' + member.last_name).trim())}&member_id=${member.id}`}
                                        className="bg-[#0A1829] rounded-lg p-3 text-center border border-[#445E77] hover:bg-[#132A42]/50 transition-colors cursor-pointer block w-full"
                                    >
                                        <div className="w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center"
                                            style={{ backgroundColor: (STATUS_COLORS[member.membership_status] || '#9FB3C8') + '20' }}>
                                            <Shield className="w-4 h-4" style={{ color: STATUS_COLORS[member.membership_status] || '#9FB3C8' }} />
                                        </div>
                                        <div className="text-sm font-bold capitalize" style={{ color: STATUS_COLORS[member.membership_status] || '#9FB3C8' }}>
                                            {member.membership_status || 'Unknown'}
                                        </div>
                                        <div className={`text-[10px] mt-0.5 ${member.membership_expires && new Date(member.membership_expires) < new Date() ? 'text-[#EF4444] font-bold' : 'text-[#9FB3C8]'}`}>
                                            {member.membership_expires ? `Expires ${new Date(member.membership_expires).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Club Status'}
                                        </div>
                                    </button>

                                    {/* Available Time */}
                                    <button
                                        onClick={() => window.location.href = `/commander/cashier?action=addtime&member=${encodeURIComponent((member.first_name + ' ' + member.last_name).trim())}&member_id=${member.id}`}
                                        className="bg-[#0A1829] rounded-lg p-3 text-center border border-[#445E77] hover:bg-[#132A42]/50 transition-colors cursor-pointer block w-full"
                                    >
                                        <div className="w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center bg-[#3B82F6]/20">
                                            <Clock className="w-4 h-4 text-[#3B82F6]" />
                                        </div>
                                        <div className="text-sm font-bold text-[#3B82F6]">
                                            {formatTime(member.time_balance_minutes)}
                                        </div>
                                        <div className="text-[10px] text-[#9FB3C8] mt-0.5">Available Time</div>
                                    </button>

                                    {/* Comps Available */}
                                    <button
                                        onClick={() => window.location.href = `/commander/comps?member=${encodeURIComponent((member.first_name + ' ' + member.last_name).trim())}&member_id=${member.id}`}
                                        className="bg-[#0A1829] rounded-lg p-3 text-center border border-[#445E77] hover:bg-[#132A42]/50 transition-colors cursor-pointer block w-full"
                                    >
                                        <div className="w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center bg-[#10B981]/20">
                                            <DollarSign className="w-4 h-4 text-[#10B981]" />
                                        </div>
                                        <div className="text-sm font-bold text-[#10B981]">
                                            {formatCurrency(member.comp_balance)}
                                        </div>
                                        <div className="text-[10px] text-[#9FB3C8] mt-0.5">Comps Available</div>
                                    </button>
                                </div>
                            </div>

                            {/* Audit Trail */}
                            {member.last_edited_by && (
                                <div className="text-xs text-[#9FB3C8] text-center px-4">
                                    Last edited by <span className="text-[#BDD0E2] font-medium">{member.last_edited_by}</span>
                                    {member.last_edited_at && <> on {new Date(member.last_edited_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at {new Date(member.last_edited_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</>}
                                </div>
                            )}

                            {/* Card Preview */}
                            {showCard ? (
                                <div className="flex flex-col items-center">
                                    <MemberCard member={member} venueName={venueName} qrCodeUrl={qrCodeUrl} />
                                    <button onClick={() => setShowCard(false)} className="mt-2 text-sm text-[#BDD0E2]">Hide Card</button>
                                </div>
                            ) : (
                                <button onClick={() => setShowCard(true)} className="w-full py-2.5 bg-[#132A42] text-[#F2F7FF] rounded-lg text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#1B3753] transition-colors">
                                    <Printer className="w-4 h-4" /> Show / Print Card
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* PIN Verification Modal */}
            {showPinModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/70"
                        onClick={() => { if (!pinLoading) { setShowPinModal(false); setPinValue(''); setPinError(''); } }}
                    />
                    <div
                        data-testid="member-detail-pin-modal"
                        className="relative bg-[#0A1829] rounded-xl w-full max-w-xs p-5 border border-[#445E77] shadow-2xl text-center"
                    >
                        <div className="w-12 h-12 bg-[#0C55C0]/20 rounded-full flex items-center justify-center mx-auto mb-3">
                            <Lock className="w-6 h-6 text-[#F2F7FF]" />
                        </div>
                        <h3 className="text-lg font-bold text-[#F2F7FF] mb-1">
                            {managerPinRequired ? 'Manager PIN Required' : 'Verify Staff PIN'}
                        </h3>
                        <p className="text-xs text-[#9FB3C8] mb-3">
                            {managerPinRequired
                                ? 'Manager Or Owner PIN Required For Restricted Changes'
                                : 'Authorized Desk Staff PIN Required To Save Changes'}
                        </p>

                        {/* 4-Digit PIN Progress Dots */}
                        <div
                            data-testid="member-detail-pin-dots"
                            className="flex items-center justify-center gap-3 mb-3"
                            aria-label={`${pinValue.length} Of 4 PIN Digits Entered`}
                        >
                            {[0, 1, 2, 3].map((idx) => (
                                <div
                                    key={idx}
                                    data-testid={`member-detail-pin-dot-${idx}`}
                                    data-filled={idx < pinValue.length ? 'true' : 'false'}
                                    className={`w-4 h-4 rounded-full border-2 transition-colors ${
                                        idx < pinValue.length
                                            ? 'bg-[#1054AE] border-[#3C82E0]'
                                            : 'bg-[#040D18] border-[#5A7590]'
                                    }`}
                                />
                            ))}
                        </div>

                        {/* Hardware Keyboard Input (Synced With Touch Keypad) */}
                        <input
                            ref={pinInputRef}
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            autoComplete="off"
                            maxLength={4}
                            data-testid="member-detail-pin-input"
                            value={pinValue}
                            onChange={(e) => { setPinValue(sanitizePinDigits(e.target.value)); setPinError(''); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') verifyPinAndSave(); }}
                            placeholder="4-Digit PIN"
                            className="w-full px-3 py-2 bg-[#040D18] border border-[#445E77] rounded-lg text-center text-lg font-mono text-[#F2F7FF] tracking-[0.5em] focus:border-[#1054AE] focus:outline-none mb-3"
                        />

                        {pinError && (
                            <div role="alert" data-testid="member-detail-pin-error" className="flex items-center justify-center gap-1.5 text-xs text-[#EF4444] mb-3">
                                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" /> <span>{pinError}</span>
                            </div>
                        )}

                        {/* Touch-Friendly 0-9 Numeric Keypad */}
                        <div data-testid="member-detail-pin-keypad" className="grid grid-cols-3 gap-2 mb-3">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                                <button
                                    key={digit}
                                    type="button"
                                    data-testid={`member-detail-pin-key-${digit}`}
                                    disabled={pinLoading}
                                    onClick={() => handlePinDigitPress(String(digit))}
                                    className="min-h-[48px] py-2.5 rounded-xl bg-[#132A42] hover:bg-[#1B3753] active:bg-[#1054AE] border border-[#445E77] text-[#F2F7FF] text-lg font-bold transition-colors select-none disabled:opacity-50"
                                >
                                    {digit}
                                </button>
                            ))}
                            <button
                                type="button"
                                data-testid="member-detail-pin-clear"
                                disabled={pinLoading || pinValue.length === 0}
                                onClick={handlePinClear}
                                className="min-h-[48px] py-2.5 rounded-xl bg-[#132A42] hover:bg-[#1B3753] active:bg-[#040D18] border border-[#445E77] text-[#BDD0E2] text-xs font-bold transition-colors select-none disabled:opacity-40"
                            >
                                Clear
                            </button>
                            <button
                                type="button"
                                data-testid="member-detail-pin-key-0"
                                disabled={pinLoading}
                                onClick={() => handlePinDigitPress('0')}
                                className="min-h-[48px] py-2.5 rounded-xl bg-[#132A42] hover:bg-[#1B3753] active:bg-[#1054AE] border border-[#445E77] text-[#F2F7FF] text-lg font-bold transition-colors select-none disabled:opacity-50"
                            >
                                0
                            </button>
                            <button
                                type="button"
                                data-testid="member-detail-pin-backspace"
                                aria-label="Delete Digit"
                                disabled={pinLoading || pinValue.length === 0}
                                onClick={handlePinBackspace}
                                className="min-h-[48px] py-2.5 rounded-xl bg-[#132A42] hover:bg-[#1B3753] active:bg-[#040D18] border border-[#445E77] text-[#BDD0E2] flex items-center justify-center transition-colors select-none disabled:opacity-40"
                            >
                                <Delete className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                data-testid="member-detail-pin-cancel"
                                disabled={pinLoading}
                                onClick={() => { setShowPinModal(false); setPinValue(''); setPinError(''); }}
                                className="flex-1 py-2.5 bg-[#132A42] hover:bg-[#1B3753] text-[#BDD0E2] rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                data-testid="member-detail-pin-confirm"
                                onClick={verifyPinAndSave}
                                disabled={pinLoading || pinValue.length !== 4}
                                className="flex-1 py-2.5 bg-[#0C55C0] hover:bg-[#0A4AA8] text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                            >
                                {pinLoading ? 'Verifying...' : 'Confirm'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
