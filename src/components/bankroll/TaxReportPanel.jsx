import BankrollHeaderAdd from './BankrollHeaderAdd';
/**
 * TAX REPORT PANEL
 * SmarterPoker Dark UI - Generate IRS-ready reports with W2-G tracking
 * Includes W-2G Document Vault for uploading and managing W-2G forms
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { FileText, Download, Calendar, AlertTriangle, Loader2, DollarSign, TrendingUp, TrendingDown, Upload, Trash2, Eye, Plus, X, Check, Camera, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { uploadBankrollFile, removeBankrollObject } from '../../lib/bankroll/receiptStorage';
import { METAL, ANIMATIONS, GRADIENTS } from './metalStyles';
import DocumentCropper from './DocumentCropper';
import { getFreshAccessToken } from '../../lib/authUtils';
import { localDay, parseLedgerDay } from '../../lib/bankroll/localDates.mjs';
import { requestErrorMessage } from '../../lib/bankroll/apiGuard.mjs';
import { formatUsd } from '../../lib/bankroll/ledgerReport.mjs';
import LiveCameraScanner from './LiveCameraScanner';
import { openBankrollFile } from './BankrollFile';

const W2G_TYPES = [
    { value: 'poker', label: 'Poker' },
    { value: 'slots', label: 'Slots' },
    { value: 'sports', label: 'Sports Bet' },
    { value: 'table_games', label: 'Table Games' },
    { value: 'other', label: 'Other' },
];

export default function TaxReportPanel({ userId }) {
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [error, setError] = useState(null);

    // W-2G Vault state
    const [w2gForms, setW2gForms] = useState([]);
    const [w2gLoading, setW2gLoading] = useState(false);
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadFile, setUploadFile] = useState(null);
    const [uploadMeta, setUploadMeta] = useState({ form_type: 'poker', source_description: '', amount: '' });
    const [dragOver, setDragOver] = useState(false);
    const [showLiveCamera, setShowLiveCamera] = useState(false);
    const [showCropper, setShowCropper] = useState(false);
    const [rawImage, setRawImage] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const fileInputRef = useRef(null);

    const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
    const [w2gError, setW2gError] = useState(null);
    // The newest request wins: switching years quickly must not let an older
    // response repaint the vault or the preview with another year's figures.
    const w2gRequest = useRef(0);
    const previewRequest = useRef(0);

    // Fetch W-2G forms when year changes, and drop a preview built for another year.
    useEffect(() => {
        previewRequest.current++;
        setReport(null);
        setLoading(false);
        if (userId) fetchW2gForms();
    }, [userId, selectedYear]);

    // The Receipt Saved sheet files a scanned W-2G into this vault while this
    // panel can already be on screen. It announces the write on the same
    // event the ledger uses, so the list refreshes without a year change.
    useEffect(() => {
        if (!userId || typeof window === 'undefined') return undefined;
        const refresh = () => fetchW2gForms();
        window.addEventListener('bankroll-updated', refresh);
        return () => window.removeEventListener('bankroll-updated', refresh);
    }, [userId, selectedYear]);

    const fetchW2gForms = async () => {
        const request = ++w2gRequest.current;
        setW2gLoading(true);
        setW2gError(null);
        try {
            const { data, error: fetchErr } = await supabase
                .from('w2g_forms')
                .select('*')
                .eq('user_id', userId)
                .eq('tax_year', selectedYear)
                .order('upload_date', { ascending: false });

            if (fetchErr) throw fetchErr;
            if (request !== w2gRequest.current) return;
            setW2gForms(data || []);
        } catch (err) {
            console.warn('W-2G fetch error:', err);
            if (request !== w2gRequest.current) return;
            setW2gForms([]);
            setW2gError('Could Not Load Your W-2G Forms');
        } finally {
            if (request === w2gRequest.current) setW2gLoading(false);
        }
    };

    const handleFileSelect = useCallback((file) => {
        if (!file) return;
        const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
        if (!validTypes.includes(file.type)) {
            setError('Only images (JPG, PNG, WEBP) and PDFs are accepted');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError('File too large (max 10MB)');
            return;
        }
        setError(null);

        // For images, open the DocumentCropper for edge detection + perspective warp
        if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                setRawImage(ev.target.result);
                setShowCropper(true);
            };
            reader.readAsDataURL(file);
        } else {
            // PDFs go straight through — no cropping needed
            setUploadFile(file);
        }
    }, []);

    const [deletingId, setDeletingId] = useState(null);

    // Handle cropped image from DocumentCropper
    const handleCropConfirm = useCallback(async (croppedBase64) => {
        setShowCropper(false);
        setRawImage(null);
        setImagePreview(croppedBase64);
        try {
            const res = await fetch(croppedBase64);
            const blob = await res.blob();
            const file = new File([blob], 'w2g-cropped.jpg', { type: 'image/jpeg' });
            setUploadFile(file);
        } catch (err) {
            console.warn('Crop image conversion failed:', err);
            setError('Could Not Process Cropped Image. Please Try Again.');
        }
    }, []);

    // Skip cropper - use original image
    const handleCropSkip = useCallback(async () => {
        setShowCropper(false);
        if (rawImage) {
            setImagePreview(rawImage);
            try {
                const res = await fetch(rawImage);
                const blob = await res.blob();
                const file = new File([blob], 'w2g-original.jpg', { type: 'image/jpeg' });
                setUploadFile(file);
            } catch (err) {
                console.warn('Original image conversion failed:', err);
                setError('Could Not Process Image. Please Try Again.');
            }
        }
        setRawImage(null);
    }, [rawImage]);

    // Handle live camera capture - already cropped by OpenCV scanner
    const handleLiveCapture = useCallback(async (capturedBase64) => {
        setShowLiveCamera(false);
        setImagePreview(capturedBase64);
        try {
            const res = await fetch(capturedBase64);
            const blob = await res.blob();
            const file = new File([blob], 'w2g-scanned.jpg', { type: 'image/jpeg' });
            setUploadFile(file);
        } catch (err) {
            console.warn('Live capture image conversion failed:', err);
            setError('Could Not Process Scanned Image. Please Try Again.');
        }
    }, []);

    const handleDrop = (e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) handleFileSelect(file);
    };

    const handleUpload = async () => {
        if (!uploadFile || !userId || uploading) return;
        setUploading(true);
        setError(null);
        let publicUrl = null;

        try {
            // The upload goes through the one module that knows the bucket.
            // `images` has no INSERT policy, so writing there was refused 403
            // for every W-2G. Existing objects stay where they are; the
            // delete path below still points at them.
            publicUrl = await uploadBankrollFile(supabase, userId, uploadFile);

            const { error: insertError } = await supabase
                .from('w2g_forms')
                .insert({
                    user_id: userId,
                    tax_year: selectedYear,
                    form_type: uploadMeta.form_type,
                    source_description: uploadMeta.source_description || null,
                    // 2026-08-15 CHECK 13 fix: this wrote `amount`, which does not exist
                    // on w2g_forms (real column: gross_amount) — the insert 42703'd and
                    // threw, so uploading a W-2G form NEVER worked.
                    gross_amount: Number.isFinite(parseFloat(uploadMeta.amount)) ? parseFloat(uploadMeta.amount) : null,
                    file_url: publicUrl,
                    file_name: uploadFile.name,
                });

            if (insertError) throw insertError;

            setUploadFile(null);
            setImagePreview(null);
            setShowLiveCamera(false);
            setRawImage(null);
            setUploadMeta({ form_type: 'poker', source_description: '', amount: '' });
            setShowUploadForm(false);
            fetchW2gForms();
        } catch (err) {
            // Never leave an orphaned storage file if the DB insert failed.
            if (publicUrl) await removeBankrollObject(supabase, publicUrl);
            console.warn('W-2G upload error:', err);
            setError('UPLOAD FAILED: ' + (err.message || 'Unknown error'));
        } finally {
            setUploading(false);
        }
    };

    const handleDeleteW2g = async (formId, fileUrl) => {
        if (!userId || deletingId) return;
        if (!confirm('Delete this W-2G form?')) return;
        setDeletingId(formId);
        try {
            // Delete the authoritative DB row FIRST (scoped to userId and verified non-empty),
            // then remove the storage object so a failed DB delete never destroys the file.
            const { data: deleted, error: delError } = await supabase
                .from('w2g_forms')
                .delete()
                .eq('id', formId)
                .eq('user_id', userId)
                .select('id')
                .maybeSingle();

            if (delError) throw delError;
            if (!deleted) throw new Error('W-2G Form Not Found');

            if (fileUrl) await removeBankrollObject(supabase, fileUrl);
            setW2gForms(prev => prev.filter(f => f.id !== formId));
        } catch (err) {
            console.warn('Delete error:', err);
            setError('DELETE FAILED');
        } finally {
            setDeletingId(null);
        }
    };

    const reportError = (res, fallback) => requestErrorMessage(res.status, fallback, { signIn: 'Please Sign In To Generate Your Tax Report' });

    const fetchPreview = async () => {
        const request = ++previewRequest.current;
        const year = selectedYear;
        setLoading(true);
        setError(null);
        setReport(null);

        try {
            const token = await getFreshAccessToken();
            if (!token) throw new Error('Please Sign In To Generate Your Tax Report');

            const res = await fetch(`/api/bankroll/tax-report?year=${year}&format=json&today=${localDay()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!res.ok) throw new Error(reportError(res, 'Could Not Generate The ' + year + ' Report'));

            const data = await res.json();
            if (request === previewRequest.current) setReport(data);
        } catch (err) {
            console.warn('Tax report error:', err);
            if (request === previewRequest.current) setError(err.message || 'Could Not Generate The Report');
        } finally {
            if (request === previewRequest.current) setLoading(false);
        }
    };

    const downloadPDF = async () => {
        setDownloading(true);
        setError(null);

        try {
            const token = await getFreshAccessToken();
            if (!token) throw new Error('Please Sign In To Download Your Tax Report');

            const res = await fetch(`/api/bankroll/tax-report?year=${selectedYear}&format=pdf&today=${localDay()}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!res.ok) throw new Error(reportError(res, 'PDF Download Failed'));

            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `poker_tax_report_${selectedYear}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            console.warn('Download error:', err);
            setError(err.message || 'PDF Download Failed');
        } finally {
            setDownloading(false);
        }
    };

    return (
        <div className="sd-panel" style={styles.container}>
            {/* Header */}
            <div style={styles.header}>
                <div style={styles.headerTitle}>
                    <FileText size={20} style={{ color: METAL.primary }} />
                    <h3 className="sd-section-title">Tax Documents</h3>
                </div>
            </div>

            {/* Year Selector */}
            <div style={styles.selectorRow}>
                <label style={styles.selectorLabel}>
                    <Calendar size={16} />
                    TAX YEAR
                </label>
                <div style={styles.yearBtnGroup}>
                    {years.map(year => (
                        <button
                            key={year}
                            onClick={() => setSelectedYear(year)}
                            className="sd-button" aria-pressed={selectedYear === year}
                        >
                            {year}
                        </button>
                    ))}
                </div>
            </div>

            {/* ━━━ W-2G DOCUMENT VAULT ━━━ */}
            <div style={styles.vaultSection}>
                <div style={styles.vaultHeader}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <FileText size={18} style={{ color: METAL.primary }} />
                        <span>W-2G DOCUMENT VAULT</span>
                    </div>
                    {showUploadForm ? (
                        <button type="button" onClick={() => setShowUploadForm(false)} className="sd-button">
                            <X size={16} /> Cancel
                        </button>
                    ) : (
                        <BankrollHeaderAdd label="Upload W-2G" onClick={() => setShowUploadForm(true)}>
                            <button type="button" onClick={() => setShowUploadForm(true)} className="sd-button">
                                <Plus size={16} /> Upload W-2G
                            </button>
                        </BankrollHeaderAdd>
                    )}
                </div>

                {/* Upload Form */}
                {showUploadForm && (
                    <div style={styles.uploadForm}>
                        {/* Live Camera Scanner */}
                        {showLiveCamera && !uploadFile && (
                            <LiveCameraScanner
                                onCapture={handleLiveCapture}
                                onClose={() => setShowLiveCamera(false)}
                            />
                        )}

                        {/* File/Camera Selection Area — only when no file selected and camera not active */}
                        {!showLiveCamera && !uploadFile && (
                            <div style={styles.w2gCaptureArea}>
                                {/* Camera Scan Button */}
                                <button
                                    type="button"
                                    className="sd-button"
                                    onClick={() => setShowLiveCamera(true)}
                                >
                                    <div style={styles.w2gCameraIcon}>
                                        <Camera size={32} />
                                    </div>
                                    <span style={styles.w2gCameraText}>TAP TO SCAN W-2G</span>
                                    <span style={styles.w2gCameraHint}>Auto-Detects And Isolates Document</span>
                                </button>

                                {/* Divider */}
                                <div style={styles.w2gDivider}>
                                    <span style={styles.w2gDividerLine} />
                                    <span style={styles.w2gDividerText}>Or</span>
                                    <span style={styles.w2gDividerLine} />
                                </div>

                                {/* File Upload Drop Zone */}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*,.pdf"
                                    style={{ display: 'none' }}
                                    onChange={(e) => handleFileSelect(e.target.files[0])}
                                />
                                <button
                                    type="button"
                                    style={{
                                        ...styles.dropZone,
                                        ...(dragOver ? styles.dropZoneActive : {}),
                                        padding: '20px',
                                        width: '100%',
                                    }}
                                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                                    onDragLeave={() => setDragOver(false)}
                                    onDrop={handleDrop}
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    <div style={{ textAlign: 'center' }}>
                                        <Upload size={22} style={{ color: METAL.textSecondary, marginBottom: 4 }} />
                                        <div style={{ color: METAL.textSecondary, fontSize: 15, fontFamily: "'Rajdhani', sans-serif", fontWeight: 600 }}>
                                            Upload From Gallery Or Drop File
                                        </div>
                                        <div style={{ color: METAL.textMuted, fontSize: 13, fontFamily: "'Rajdhani', sans-serif" }}>
                                            JPG, PNG, WEBP, PDF - Max 10MB
                                        </div>
                                    </div>
                                </button>
                            </div>
                        )}

                        {/* File Selected Preview */}
                        {uploadFile && (
                            <div style={styles.w2gFilePreview}>
                                {imagePreview ? (
                                    <img src={imagePreview} alt="W-2G Preview" style={styles.w2gPreviewImage} />
                                ) : (
                                    <div style={styles.w2gFileInfo}>
                                        <Check size={28} style={{ color: METAL.success, marginBottom: 6 }} />
                                        <div style={{ color: '#fff', fontSize: 16, fontFamily: "'Rajdhani', sans-serif", fontWeight: 600 }}>
                                            {uploadFile.name}
                                        </div>
                                    </div>
                                )}
                                <button
                                    onClick={() => { setUploadFile(null); setImagePreview(null); }}
                                    className="sd-button"
                                >
                                    <RefreshCw size={12} />
                                    CHANGE
                                </button>
                            </div>
                        )}

                        {/* Metadata Inputs */}
                        <div style={styles.metaRow}>
                            <div style={{ flex: 1 }}>
                                <label style={styles.metaLabel}>SOURCE TYPE</label>
                                <select
                                    value={uploadMeta.form_type}
                                    onChange={(e) => setUploadMeta(p => ({ ...p, form_type: e.target.value }))}
                                    style={styles.metaSelect}
                                >
                                    {W2G_TYPES.map(t => (
                                        <option key={t.value} value={t.value}>{t.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div style={{ flex: 1 }}>
                                <label style={styles.metaLabel}>AMOUNT ($)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    placeholder="0.00"
                                    value={uploadMeta.amount}
                                    onChange={(e) => setUploadMeta(p => ({ ...p, amount: e.target.value }))}
                                    style={styles.metaInput}
                                />
                            </div>
                        </div>

                        <div style={{ marginBottom: 14 }}>
                            <label style={styles.metaLabel}>DESCRIPTION (Optional)</label>
                            <input
                                type="text"
                                placeholder="e.g. Bellagio Main Event, DraftKings Super Bowl"
                                value={uploadMeta.source_description}
                                onChange={(e) => setUploadMeta(p => ({ ...p, source_description: e.target.value }))}
                                style={styles.metaInput}
                            />
                        </div>

                        {/* Upload Button */}
                        <button
                            onClick={handleUpload}
                            disabled={!uploadFile || uploading}
                            style={{
                                ...styles.uploadBtn,
                                opacity: (!uploadFile || uploading) ? 0.5 : 1,
                            }}
                        >
                            {uploading ? (
                                <><Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> UPLOADING...</>
                            ) : (
                                <><Upload size={18} /> SAVE W-2G FORM</>
                            )}
                        </button>
                    </div>
                )}

                {/* Uploaded Forms List */}
                {w2gLoading ? (
                    <div style={styles.vaultEmpty}>
                        <Loader2 size={20} style={{ animation: 'spin 1s linear infinite', color: METAL.primary }} />
                    </div>
                ) : w2gError ? (
                    <div style={styles.vaultEmpty} role="alert">
                        <span style={{ color: METAL.danger, fontSize: 15, fontWeight: 600 }}>{w2gError}</span>
                        <button type="button" className="sd-button" onClick={fetchW2gForms}>Retry</button>
                    </div>
                ) : w2gForms.length === 0 ? (
                    <div style={styles.vaultEmpty}>
                        <span style={{ color: METAL.textMuted, fontSize: 15, fontFamily: "'Rajdhani', sans-serif", fontWeight: 500 }}>
                            No W-2G Forms Uploaded For {selectedYear}
                        </span>
                    </div>
                ) : (
                    <div style={styles.formsList}>
                        {w2gForms.map(form => (
                            <div key={form.id} style={styles.formCard}>
                                <div style={styles.formCardLeft}>
                                    <div style={styles.formTypeBadge}>
                                        {W2G_TYPES.find(t => t.value === form.form_type)?.label || form.form_type}
                                    </div>
                                    <div style={styles.formCardMeta}>
                                        {form.source_description && (
                                            <span style={{ color: METAL.textPrimary, fontSize: 15, fontWeight: 600 }}>
                                                {form.source_description}
                                            </span>
                                        )}
                                        <span style={{ color: METAL.textSecondary, fontSize: 14 }}>
                                            {form.file_name || 'W-2G Form'} • {parseLedgerDay(form.upload_date || form.created_at).toLocaleDateString()}
                                        </span>
                                    </div>
                                </div>
                                <div style={styles.formCardRight}>
                                    {form.gross_amount !== null && form.gross_amount !== undefined && (
                                        <span style={styles.formAmount}>
                                            {formatUsd(form.gross_amount)}
                                        </span>
                                    )}
                                    {/* THE TWO FIGURES A RETURN ASKS FOR, APART.
                                        Migration 20260908232953 split federal
                                        from state on w2g_forms for exactly this
                                        reason, the reader has been filling both
                                        in since, and nothing on any screen has
                                        ever shown them. A player filing a
                                        return had the combined number and no
                                        way to get back to the two the form
                                        prints. */}
                                    {(form.federal_withheld !== null && form.federal_withheld !== undefined)
                                        || (form.state_withheld !== null && form.state_withheld !== undefined) ? (
                                            <span style={styles.formWithholdingSplit}>
                                                {`Fed ${formatUsd(form.federal_withheld)}`}
                                                {' \u00b7 '}
                                                {`State ${formatUsd(form.state_withheld)}`}
                                            </span>
                                        ) : null}
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                            type="button"
                                            onClick={() => openBankrollFile(form.file_url)}
                                            className="sd-button"
                                            title="View W-2G Form"
                                            aria-label="View W-2G Form"
                                        >
                                            <Eye size={16} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={deletingId === form.id}
                                            onClick={() => handleDeleteW2g(form.id, form.file_url)}
                                            style={{ ...styles.formActionBtn, ...styles.formDeleteBtn, opacity: deletingId === form.id ? 0.5 : 1 }}
                                            title="Delete W-2G Form"
                                            aria-label="Delete W-2G Form"
                                        >
                                            <Trash2 size={16} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Action Buttons */}
            <div style={styles.actionRow}>
                <button
                    onClick={fetchPreview}
                    disabled={loading}
                    className="sd-button"
                >
                    {loading ? (
                        <><Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> GENERATING...</>
                    ) : (
                        <><FileText size={18} /> PREVIEW REPORT</>
                    )}
                </button>
            </div>

            {/* Error */}
            {error && (
                <div style={styles.errorBox}>
                    <AlertTriangle size={18} />
                    {error}
                </div>
            )}

            {/* Report Preview */}
            {report && (
                <div style={styles.reportContainer}>
                    {/* Summary Stats */}
                    <div style={styles.statsGrid}>
                        <div style={styles.statBox}>
                            <div style={styles.statIcon}>
                                <TrendingUp size={20} />
                            </div>
                            <span style={styles.statValue}>
                                {formatUsd(report.summary?.totalWinnings)}
                            </span>
                            <span style={styles.statLabel}>GROSS WINNINGS</span>
                        </div>
                        <div style={styles.statBox}>
                            <div style={{ ...styles.statIcon, background: 'rgba(238, 86, 81,0.15)', borderColor: METAL.danger }}>
                                <TrendingDown size={20} style={{ color: METAL.danger }} />
                            </div>
                            <span style={{ ...styles.statValue, color: METAL.danger }}>
                                {formatUsd(report.summary?.totalLosses)}
                            </span>
                            <span style={styles.statLabel}>GROSS LOSSES</span>
                        </div>
                        <div style={styles.statBox}>
                            <div style={{ ...styles.statIcon, background: 'rgba(113, 170, 200,0.15)', borderColor: METAL.cyan }}>
                                <DollarSign size={20} style={{ color: METAL.cyan }} />
                            </div>
                            <span style={{
                                ...styles.statValue,
                                color: (report.summary?.netGamblingResult || 0) >= 0 ? METAL.success : METAL.danger
                            }}>
                                {formatUsd(report.summary?.netGamblingResult)}
                            </span>
                            <span style={styles.statLabel}>NET RESULT</span>
                        </div>
                    </div>

                    {/* Session Breakdown */}
                    <div style={styles.breakdownSection}>
                        <div style={styles.sectionHeader}>BREAKDOWN</div>
                        <div style={styles.breakdownGrid}>
                            <div style={styles.breakdownCard}>
                                <span style={styles.breakdownLabel}>CASH GAMES</span>
                                <span style={{
                                    ...styles.breakdownValue,
                                    color: (report.breakdown?.cashGame?.net || 0) >= 0 ? METAL.success : METAL.danger
                                }}>
                                    {formatUsd(report.breakdown?.cashGame?.net)}
                                </span>
                            </div>
                            <div style={styles.breakdownCard}>
                                <span style={styles.breakdownLabel}>TOURNAMENTS</span>
                                <span style={{
                                    ...styles.breakdownValue,
                                    color: (report.breakdown?.tournament?.net || 0) >= 0 ? METAL.success : METAL.danger
                                }}>
                                    {formatUsd(report.breakdown?.tournament?.net)}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* What the year comes to once the loss rules apply */}
                    <div style={styles.breakdownSection}>
                        <div style={styles.sectionHeader}>{report.year} SUMMARY · {report.summary?.totalSessions || 0} SESSIONS</div>
                        <div style={styles.breakdownGrid}>
                            <div style={styles.breakdownCard}>
                                <span style={styles.breakdownLabel}>{(report.summary?.lossDeductionRate ?? 1) < 1 ? 'DEDUCTIBLE LOSSES (90%)' : 'DEDUCTIBLE LOSSES'}</span>
                                <span style={styles.breakdownValue}>{formatUsd(-(report.summary?.deductibleLosses || 0))}</span>
                            </div>
                            <div style={styles.breakdownCard}>
                                <span style={styles.breakdownLabel}>TAXABLE GAMBLING INCOME</span>
                                <span style={styles.breakdownValue}>{formatUsd(report.summary?.taxableIncome)}</span>
                            </div>
                            <div style={styles.breakdownCard}>
                                <span style={styles.breakdownLabel}>RECORDED EXPENSES</span>
                                <span style={styles.breakdownValue}>{formatUsd(-(report.summary?.totalExpenses || 0))}</span>
                            </div>
                        </div>
                    </div>

                    {/* W2-G Alerts (auto-detected) */}
                    {report.w2gEvents?.length > 0 && (
                        <div style={styles.w2gSection}>
                            <div style={styles.w2gSectionHeader}>
                                <AlertTriangle size={18} style={{ color: METAL.primary }} />
                                W-2G REPORTABLE ({report.w2gEvents.length})
                            </div>
                            {report.w2gEvents.map((event, i) => (
                                <div key={i} style={styles.w2gRow}>
                                    <div>
                                        <span style={styles.w2gDate}>{event.date}</span>
                                        <span style={styles.w2gVenue}>{event.venue}</span>
                                    </div>
                                    <span style={styles.w2gAmount}>
                                        {formatUsd(event.amount)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Uploaded W-2G Forms in Report */}
                    {w2gForms.length > 0 && (
                        <div style={styles.w2gSection}>
                            <div style={styles.w2gSectionHeader}>
                                <FileText size={18} style={{ color: METAL.primary }} />
                                UPLOADED W-2G FORMS ({w2gForms.length})
                            </div>
                            {w2gForms.map((form) => (
                                <div key={form.id} style={styles.w2gRow}>
                                    <div>
                                        <span style={styles.w2gDate}>
                                            {W2G_TYPES.find(t => t.value === form.form_type)?.label || form.form_type}
                                        </span>
                                        <span style={styles.w2gVenue}>
                                            {form.source_description || form.file_name}
                                        </span>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <span style={styles.w2gAmount}>
                                            {form.gross_amount !== null && form.gross_amount !== undefined ? formatUsd(form.gross_amount) : '-'}
                                        </span>
                                        {(form.federal_withheld !== null && form.federal_withheld !== undefined)
                                            || (form.state_withheld !== null && form.state_withheld !== undefined) ? (
                                                <div style={styles.w2gWithholdingSplit}>
                                                    {`Fed ${formatUsd(form.federal_withheld)}`}
                                                    {' \u00b7 '}
                                                    {`State ${formatUsd(form.state_withheld)}`}
                                                </div>
                                            ) : null}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Download Button */}
                    <button
                        onClick={downloadPDF}
                        disabled={downloading}
                        className="sd-button sd-primary"
                    >
                        {downloading ? (
                            <><Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> GENERATING PDF...</>
                        ) : (
                            <><Download size={20} /> DOWNLOAD PDF</>
                        )}
                    </button>
                </div>
            )}

            <style>{ANIMATIONS}</style>

            {/* Document Cropper Overlay — for gallery image uploads */}
            {showCropper && rawImage && (
                <DocumentCropper
                    imageSrc={rawImage}
                    onConfirm={handleCropConfirm}
                    onCancel={handleCropSkip}
                />
            )}
        </div>
    );
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   SMARTERPOKER DARK STYLES — Large fonts, defined borders
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const styles = {
    container: {
        position: 'relative',

        overflow: 'hidden',
    },
    header: {
        padding: '20px 20px 16px',
        borderBottom: `2px solid ${METAL.highlight}`,
    },
    headerTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 18,
        fontWeight: 700,
        letterSpacing: '0.08em',
        color: METAL.textPrimary,
        marginBottom: 4,
    },
    headerHint: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: METAL.textSecondary,
        marginLeft: 30,
    },

    // Year Selector
    selectorRow: {
        padding: '18px 20px',
        borderBottom: `2px solid ${METAL.highlight}`,
    },
    selectorLabel: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.textSecondary,
        letterSpacing: '0.1em',
        marginBottom: 12,
    },
    yearBtnGroup: {
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
    },
    yearBtn: {
        padding: '10px 20px',
        background: GRADIENTS.metalButton,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 16,
        fontWeight: 700,
        color: METAL.textSecondary,
        cursor: 'pointer',
        transition: 'all 0.2s',
    },
    yearBtnActive: {
        background: METAL.primaryDim,
        borderColor: METAL.primary,
        color: METAL.primary,
    },

    // ━━━ W-2G VAULT ━━━
    vaultSection: {
        borderBottom: `2px solid ${METAL.highlight}`,
    },
    vaultHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 20px',
        background: METAL.mid,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 16,
        fontWeight: 700,
        color: METAL.textPrimary,
        letterSpacing: '0.08em',
        borderBottom: `2px solid ${METAL.highlight}`,
    },
    addFormBtn: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 18px',
        background: GRADIENTS.cyanAction,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.primary,
        letterSpacing: '0.05em',
        cursor: 'pointer',
        transition: 'all 0.2s',
    },
    uploadForm: {
        padding: '18px 20px',
        background: 'rgba(0,0,0,0.15)',
        borderBottom: `1px solid ${METAL.highlight}`,
    },
    dropZone: {
        padding: '32px 20px',
        border: `2px dashed ${METAL.highlight}`,
        borderRadius: 12,
        cursor: 'pointer',
        transition: 'all 0.2s',
        marginBottom: 16,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dropZoneActive: {
        borderColor: METAL.primary,
        background: METAL.primaryDim,
    },
    dropZoneHasFile: {
        borderColor: METAL.success,
        borderStyle: 'solid',
        background: 'rgba(29,155,240,0.06)',
    },
    metaRow: {
        display: 'flex',
        gap: 12,
        marginBottom: 12,
    },
    metaLabel: {
        display: 'block',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.textSecondary,
        letterSpacing: '0.08em',
        marginBottom: 6,
    },
    metaSelect: {
        width: '100%',
        padding: '12px 14px',
        background: METAL.darkest,
        border: `2px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: METAL.textPrimary,
        fontSize: 16,
        fontFamily: "'Rajdhani', sans-serif",
        fontWeight: 600,
        outline: 'none',
    },
    metaInput: {
        width: '100%',
        padding: '12px 14px',
        background: METAL.darkest,
        border: `2px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: METAL.textPrimary,
        fontSize: 16,
        fontFamily: "'Rajdhani', sans-serif",
        fontWeight: 600,
        outline: 'none',
        boxSizing: 'border-box',
    },
    uploadBtn: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        width: '100%',
        padding: '14px',
        background: METAL.primary,
        border: 'none',
        borderRadius: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 16,
        fontWeight: 700,
        color: '#fff',
        letterSpacing: '0.06em',
        cursor: 'pointer',
    },
    vaultEmpty: {
        padding: '24px 20px',
        textAlign: 'center',
    },
    formsList: {
        padding: '10px 14px 14px',
    },
    formCard: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 14px',
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        marginBottom: 8,
    },
    formCardLeft: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flex: '1 1 220px',
        minWidth: 0,
    },
    formTypeBadge: {
        padding: '4px 12px',
        background: METAL.primaryDim,
        border: `2px solid ${METAL.primary}`,
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.primary,
        letterSpacing: '0.05em',
        whiteSpace: 'nowrap',
    },
    formCardMeta: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        fontFamily: "'Rajdhani', sans-serif",
        minWidth: 0,
        overflow: 'hidden',
    },
    formCardRight: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 12,
        flex: '1 1 auto',
        minWidth: 0,
    },
    formAmount: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 17,
        fontWeight: 700,
        color: METAL.primary,
    },
    // Quieter than the gross on purpose. The gross is what the form is about;
    // the split is what somebody copies onto a return once a year.
    formWithholdingSplit: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 12,
        fontWeight: 600,
        color: METAL.textSecondary,
    },
    formActionBtn: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 44,
        height: 44,
        background: METAL.mid,
        border: `2px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: METAL.textSecondary,
        cursor: 'pointer',
        transition: 'all 0.2s',
    },
    formDeleteBtn: {
        color: METAL.danger,
        borderColor: 'rgba(238, 86, 81,0.4)',
    },

    // ━━━ ACTION / REPORT STYLES ━━━
    actionRow: {
        padding: '18px 20px',
    },
    previewBtn: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        width: '100%',
        padding: '16px',
        background: METAL.primary,
        border: 'none',
        borderRadius: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 17,
        fontWeight: 700,
        color: '#fff',
        letterSpacing: '0.06em',
        cursor: 'pointer',
    },
    errorBox: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        margin: '0 20px 18px',
        padding: '16px',
        background: 'rgba(238, 86, 81,0.1)',
        border: `2px solid ${METAL.danger}`,
        borderRadius: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 15,
        fontWeight: 700,
        color: METAL.danger,
        letterSpacing: '0.06em',
    },
    reportContainer: {
        padding: '0 20px 20px',
    },
    statsGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 112px), 1fr))',
        gap: 12,
        marginBottom: 18,
    },
    statBox: {
        padding: 16,
        background: METAL.darkest,
        border: `2px solid ${METAL.highlight}`,
        borderRadius: 12,
        textAlign: 'center',
    },
    statIcon: {
        width: 38,
        height: 38,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '0 auto 8px',
        background: METAL.primaryDim,
        border: `2px solid ${METAL.primary}`,
        borderRadius: '50%',
        color: METAL.primary,
    },
    statValue: {
        display: 'block',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 22,
        fontWeight: 800,
        color: METAL.primary,
    },
    statLabel: {
        display: 'block',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.textMuted,
        letterSpacing: '0.08em',
        marginTop: 4,
    },
    breakdownSection: {
        marginBottom: 18,
    },
    sectionHeader: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.textSecondary,
        letterSpacing: '0.1em',
        marginBottom: 10,
    },
    breakdownGrid: {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 12,
    },
    breakdownCard: {
        padding: 16,
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        textAlign: 'center',
    },
    breakdownLabel: {
        display: 'block',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.textSecondary,
        letterSpacing: '0.08em',
        marginBottom: 6,
    },
    breakdownValue: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 24,
        fontWeight: 800,
    },

    // W-2G Report sections
    w2gSection: {
        background: METAL.darkest,
        border: `2px solid ${METAL.highlight}`,
        borderRadius: 12,
        overflow: 'hidden',
        marginBottom: 18,
    },
    w2gSectionHeader: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '14px 16px',
        background: METAL.mid,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 15,
        fontWeight: 700,
        color: METAL.textPrimary,
        letterSpacing: '0.08em',
        borderBottom: `2px solid ${METAL.highlight}`,
    },
    w2gRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 16px',
        borderBottom: `1px solid ${METAL.mid}`,
    },
    w2gDate: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 15,
        fontWeight: 700,
        color: METAL.textPrimary,
        marginRight: 10,
    },
    w2gVenue: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: METAL.textSecondary,
    },
    w2gAmount: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 18,
        fontWeight: 700,
        color: METAL.primary,
    },
    w2gWithholdingSplit: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 12,
        fontWeight: 600,
        color: METAL.textSecondary,
        whiteSpace: 'nowrap',
        marginTop: 2,
    },

    downloadBtn: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        width: '100%',
        padding: '18px',
        background: GRADIENTS.cyanAction,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 12,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 18,
        fontWeight: 700,
        color: '#edf6ff',
        letterSpacing: '0.06em',
        cursor: 'pointer',
    },

    // ━━━ W-2G DOCUMENT SCANNER STYLES ━━━
    w2gCaptureArea: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        marginBottom: 16,
    },
    w2gCameraBtn: {
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '24px 0',
    },
    w2gCameraIcon: {
        width: 64,
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,180,255,0.1)',
        border: `2px dashed ${METAL.primary}`,
        borderRadius: '50%',
        color: METAL.primary,
        marginBottom: 12,
    },
    w2gCameraText: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 15,
        fontWeight: 700,
        letterSpacing: '0.12em',
        color: '#fff',
        margin: 0,
    },
    w2gCameraHint: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 13,
        color: 'rgba(255,255,255,0.4)',
        marginTop: 4,
    },
    w2gDivider: {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        padding: '0 24px',
        margin: '4px 0 12px',
    },
    w2gDividerLine: {
        flex: 1,
        height: 1,
        background: 'rgba(255,255,255,0.1)',
    },
    w2gDividerText: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.3)',
        fontFamily: 'Inter, -apple-system, sans-serif',
    },
    w2gFilePreview: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        padding: '16px',
        border: `2px solid ${METAL.success}`,
        borderRadius: 12,
        background: 'rgba(29,155,240,0.06)',
        marginBottom: 16,
    },
    w2gPreviewImage: {
        maxWidth: '100%',
        maxHeight: 200,
        objectFit: 'contain',
        borderRadius: 8,
        border: `2px solid ${METAL.highlight}`,
    },
    w2gFileInfo: {
        textAlign: 'center',
    },
    w2gChangeBtn: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 14px',
        background: 'rgba(255,255,255,0.1)',
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 13,
        fontWeight: 600,
        letterSpacing: '0.08em',
        color: 'rgba(255,255,255,0.6)',
        cursor: 'pointer',
    },
};
