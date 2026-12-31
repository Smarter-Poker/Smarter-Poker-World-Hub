/**
 * Create Home Game Group Page
 * Allows players to create and host their own poker home games
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { setupScheduleProblem, startProblem, locationProblem } from '../../../../src/lib/home-games/hostSchedule.mjs';
import { BUILT_IN_EMBLEMS, QUICK_GAME_PRESETS } from '../../../../src/lib/home-games/powerPack.mjs';
import { scheduleTimeZoneForVenue, US_SCHEDULE_TIME_ZONES, US_STATE_TIME_ZONES, venueTodayIso } from '../../../../src/lib/poker-near-me/pnmToday.mjs';
import { toast } from '../../../../src/stores/toastStore';
import { verifyPhoneHref } from '../../../../src/lib/home-games/hostVerification.mjs';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import {
  ArrowLeft,
  Home,
  MapPin,
  Lock,
  Globe,
  DollarSign,
  Calendar,
  Loader2,
  Check,
  ChevronRight,
  Share2,
  Users,
  Clock,
  Image as ImageIcon,
  FileText,
  Upload,
  AlertCircle,
  X,
  Trophy,
  Plus,
} from 'lucide-react';
import HomeGameAdImport from '../../../../src/components/home-games/HomeGameAdImport';
import LocalPlayersWaiting from '../../../../src/components/home-games/LocalPlayersWaiting';
import dynamic from 'next/dynamic';
const HomeSetupInvite = dynamic(
  () => import('../../../../src/components/home-games/HomeSetupInvite'),
  { ssr: false }
);
// Only loaded when a new host schedules the first occurrence.
const CreateGameForm = dynamic(
  () => import('../../../../src/components/commander/home-games/CreateGameForm'),
  { ssr: false }
);
// Dan-fix/maps-leaflet: swapped from GoogleMapPicker (which needs Google Maps
// Platform billing) to LeafletLocationPicker. Same stack Poker Near Me uses -
// Leaflet + CartoDB tiles + Nominatim geocoding. Zero cost, no API key, no
// Google Cloud project dependency. The component exposes the same prop
// interface as GoogleMapPicker so this is a drop-in replacement.
// SSR-TDZ-FIX: Leaflet is a browser-only CDN library. Static import pulls it
// into the SSR bundle even though ensureLeaflet() guards server-side execution.
// Dynamic import with ssr:false excludes it from the SSR bundle entirely,
// eliminating any residual TDZ risk from the Leaflet module tree.
const LeafletLocationPicker = dynamic(
  () => import('../../../../src/components/maps/LeafletLocationPicker'),
  { ssr: false }
);
import { hostPrefill } from '../../../../src/lib/home-games/localInterest.mjs';
import { FIRST_SESSION, nextSetupSession, draftKey, readSetup, writeSetup, serverDraftFields, chooseDraft, WIZARD_STEPS, RESULT_STEP } from '../../../../src/lib/home-games/createDraft.mjs';
import { HOST_TERMS, HOST_TERMS_TITLE, HOST_TERMS_AGREEMENT, acceptHomeGameTerms } from '../../../../src/lib/home-games/terms.mjs';
import { trustErrorCode, trustErrorMessage } from '../../../../src/lib/home-games/trustMessages.mjs';
import { pausedMessage } from '../../../../src/lib/home-games/featureSwitches.mjs';
import { listingFieldsProblem } from '../../../../src/lib/home-games/listingText.mjs';
import { PaymentWordingWarning } from '../../../../src/components/home-games/PaymentSafetyNotice';
import { getAccessToken, getAuthUserId } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { publishPlannedHomeGameTournaments, submitHomeGameOccurrence } from '../../../../src/lib/home-games/tournamentPublication.mjs';

const GAME_TYPES = [
  { value: 'nlhe', label: "No Limit Hold'em" },
  { value: 'plo', label: 'Pot Limit Omaha' },
  { value: 'plo5', label: 'Five Card Omaha' },
  { value: 'plo6', label: 'Six Card Omaha' },
  { value: 'mixed', label: 'Mixed Games' },
  { value: 'tournament', label: 'Tournament' },
];

const STAKES_OPTIONS = ['$0.25/$0.50', '$0.50/$1', '$1/$2', '$1/$3', '$2/$5', '$5/$10', 'Custom'];

const DAYS_OF_WEEK = [
  { value: 'monday', label: 'Mon', full: 'Monday' },
  { value: 'tuesday', label: 'Tue', full: 'Tuesday' },
  { value: 'wednesday', label: 'Wed', full: 'Wednesday' },
  { value: 'thursday', label: 'Thu', full: 'Thursday' },
  { value: 'friday', label: 'Fri', full: 'Friday' },
  { value: 'saturday', label: 'Sat', full: 'Saturday' },
  { value: 'sunday', label: 'Sun', full: 'Sunday' },
];

export default function CreateHomeGamePage() {
  // Key every stateful control and pending operation to the current account.
  // The form starts over only when a signed-in account leaves. Learning who
  // the host is (nobody yet, then an account) keeps what they already typed.
  const [{owner,form},setSession]=useState(FIRST_SESSION);
  useEffect(()=>{
    let active=true;
    let subscription;
    const setOwner=next=>setSession(current=>nextSetupSession(current,next));
    const sync=()=>setOwner(getAuthUserId());
    sync();
    window.addEventListener('storage',sync);
    window.addEventListener('pageshow',sync);
    import('../../../../src/lib/supabase').then(({supabase})=>{
      if (!active) return;
      subscription=supabase.auth.onAuthStateChange((_event,session)=>setOwner(session?.user?.id || null)).data.subscription;
    }).catch(()=>{if (active) setOwner(null);});
    return ()=>{
      active=false;
      subscription?.unsubscribe();
      window.removeEventListener('storage',sync);
      window.removeEventListener('pageshow',sync);
    };
  },[]);
  return <SetupWizard key={form} owner={owner}/>;
}

function SetupWizard({owner}) {
  const router = useRouter();
  const localeApi = usePlayerLocale({});
  const tx = (key, fallback, vars = null) =>
    typeof localeApi?.t === 'function' ? localeApi.t(key, vars) : fallback;

  const [step, setStep] = useState(1);
  // Host Terms must be agreed on the Ready step before the group is created.
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [createdGroup, setCreatedGroup] = useState(null);
  const [createdSocialPage, setCreatedSocialPage] = useState(null);
  const [tournamentPublication, setTournamentPublication] = useState(null);
  const groupSubmissionLockRef = useRef(false);
  const [eventSubmitting, setEventSubmitting] = useState(false);
  const eventSubmissionLockRef = useRef(false);
  const [firstGameNeedsReview, setFirstGameNeedsReview] = useState(false);
  // Dan-fix/first-game-collapse (2026-05-12): the "Schedule First Game" panel
  // now collapses behind a toggle and prefills every overlapping field from
  // the group the user just created. Most of the form previously duplicated
  // info they had already entered - confusing UX. Default closed so the
  // success screen is clean; user opts in to scheduling a game right away.
  const [showFirstGameForm, setShowFirstGameForm] = useState(false);
  // Audit-fix/event-error-ui (2026-05-12): the Schedule First Game submission
  // path previously swallowed every error in a console.warn - user saw no
  // feedback when the API rejected the request (which it always does because
  // of field-name mismatches between CreateGameForm and /api/home-games/events).
  // Surface failures inline so the host knows what to fix.
  const [firstGameError, setFirstGameError] = useState(null);
  // Phase 41/audit-fix-B9 + Audit-fix/event-idempotency: shared token factory.
  // Moved here (before first use) to avoid TDZ - `const` arrow functions are
  // not hoisted; calling makeToken() before this line was a runtime
  // `ReferenceError: Cannot access 'makeToken' before initialization`.
  // Used for both the group submission token (submissionTokenRef) and the
  // per-event submission token (eventSubmissionTokenRef) below.
  const makeToken = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36);

  // Audit-fix/event-idempotency (2026-05-12): per-submission idempotency token
  // so a double-click never creates two events. Rotated after a 2xx or
  // parseable 4xx (server processed and rejected).
  const eventSubmissionTokenRef = useRef(makeToken());

  // Dan-fix/banner-existing-host (2026-05-11): track whether the user
  // already owns at least one home group. `null` = still checking, `0` = new
  // host (show welcome banner), `>0` = existing host (suppress banner +
  // switch wizard copy from "first" to "additional"). Loaded once on mount
  // from the user's own auth session - no PII leakage since the query is
  // restricted to caller via RLS.
  const [existingGroupCount, setExistingGroupCount] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { ensureAuthReady } = await import('../../../../src/lib/authUtils');
        const { supabase: sb } = await import('../../../../src/lib/supabase');
        const authUser = await ensureAuthReady(sb);
        if (!authUser || !authUser.id) return; // unauthenticated - submit path handles redirect
        const { count, error: cntErr } = await sb
          .from('commander_home_groups')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', authUser.id);
        if (cancelled) return;
        if (cntErr) {
          console.warn('[home-games-create] existing group count failed:', cntErr.message);
          setExistingGroupCount(0); // fall back to "new host" copy on error
        } else {
          setExistingGroupCount(count || 0);
          // Listing a game is the Home Game plan, so every way to this page asks
          // what the Host button asks. Only a confirmed no moves anybody: a
          // failed check never turns a paying host away.
          if (!count) {
            const { getFreshAccessToken } = await import('../../../../src/lib/authUtils');
            const { checkCommanderAccess, homeGameSignupPath } = await import('../../../../src/lib/home-games/signupIntent.mjs');
            const { resolveCommanderHref } = await import('../../../../src/lib/commander/openClubCommander');
            const token = await getFreshAccessToken();
            const allowed = token ? await checkCommanderAccess(token) : null;
            if (!cancelled && allowed === false)
              window.location.replace(resolveCommanderHref(homeGameSignupPath(window.location.pathname + window.location.search)));
          }
        }
      } catch (ex) {
        if (!cancelled) {
          console.warn('[home-games-create] existing group count threw:', ex);
          setExistingGroupCount(0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [owner]);

  // Dan-fix/error-visibility (2026-05-11): when a submit fails on step 3
  // and the error message renders in the top of <main>, the user is
  // typically scrolled near the bottom (where the Create button lives) and
  // never sees the failure. Scrolling top on error so the failure surfaces.
  const errorRef = useRef(null);

  // Dan-fix/error-visibility (2026-05-11): whenever an error message appears,
  // scroll it into view smoothly. Without this, submit failures on step 3
  // are invisible because the user is scrolled near the Create button at the
  // bottom and the error renders at the top of <main>.
  useEffect(() => {
    if (error && errorRef.current && typeof errorRef.current.scrollIntoView === 'function') {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  // ── PHASE 17 - hard logo requirement ──────────────────────────────
  // profile_photo_url is filled in by the Supabase Storage upload
  // before the user is allowed to click "Create Group". See the Logo
  // panel on step 3 below.
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState(null);
  const logoInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // Phase 41/audit-fix-B9: idempotency token kept stable across retries.
  // We rotate it after the server confirms a 2xx OR returns a parseable 4xx
  // (= it processed our input and rejected it). Network errors / 5xx keep
  // the token so a retry doesn't create a duplicate group if the original
  // request actually succeeded server-side.
  // NOTE: makeToken is declared above, before eventSubmissionTokenRef, to avoid TDZ.
  const submissionTokenRef = useRef(makeToken());

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    game_type: 'nlhe',
    stakes: '$1/$2',
    custom_stakes: '',
    min_buyin: 100,
    max_buyin: 500,
    max_players: 9,
    visibility: 'private',
    requires_approval: true,
    city: '',
    state: '',
    neighborhood: '',
    approximate_lat: null,
    approximate_lng: null,
    recurring: false,
    first_date: '',
    timezone: '',
    schedule_days: [],
    start_time: '19:00',
    end_time: '',
    profile_photo_url: '', // Phase 17: required, uploaded on step 3
    cover_photo_url: '',
    // Phase 41: multi-table support. tables_count===1 keeps the legacy
    // single-game flow (top-level game_type/stakes apply). When >1, the
    // per-table `tables` array carries each table's { game_type, stakes,
    // custom_stakes } and is shipped under settings.tables.
    tables_count: 1,
    tables: [],
    // Dan-fix/tournaments: optional tournament schedule. host_a_home_game
    // step 3 surfaces a Yes/No toggle; when on, the host adds 1+ tournaments
    // with name + buy-in + starting stack + structure + date/time + entries
    // cap. Persisted to commander_home_groups.settings.tournaments.
    schedules_tournaments: false,
    tournaments: [],
  });

  const blank=useRef(formData);
  // "Host This Game" on a local interest card opens the wizard filled in with
  // what players asked for. It becomes the blank form, so it is not a draft
  // until the host changes something, and a saved draft still wins.
  useEffect(()=>{
    const asked=hostPrefill(window.location.search,STAKES_OPTIONS);
    if (!asked) return;
    const empty=blank.current;
    blank.current={...empty,...asked};
    setFormData(old=>old===empty?blank.current:{...old,...asked});
  },[]);
  const previousDraft=useRef(null);
  const [saved,setSaved]=useState(null);
  const [ready,setReady]=useState(false);
  const [draftNotice,setDraftNotice]=useState('');
  const [storageError,setStorageError]=useState('');
  const [previewOpen,setPreviewOpen]=useState(false);
  const [confirmDiscardOpen,setConfirmDiscardOpen]=useState(false);

  useEffect(()=>{
    if (!owner || owner!==getAuthUserId()) return;
    try {
      const raw=window.localStorage.getItem(draftKey(owner));
      previousDraft.current=raw;
      setSaved(readSetup(owner,raw));
    } catch {
      setStorageError('Draft Storage Is Unavailable On This Device.');
    }
    setReady(true);
    // The account's server draft resumes on another device; it wins when it
    // is newer than this device's copy. A pending local creation always wins.
    let live=true;
    import('../../../../src/lib/supabase').then(({supabase})=>supabase.rpc('hg_setup_draft_load')).then(({data,error})=>{
      if (!live || error || !data || owner!==getAuthUserId()) return;
      setSaved(local=>{
        const choice=chooseDraft(local,data,owner);
        if (choice?.source!=='server') return local;
        return {...choice.draft,operation:submissionTokenRef.current,fromServer:true};
      });
    }).catch(()=>{});
    return ()=>{live=false;};
  },[owner]);

  // Server copy of the draft, a moment after the last change. Local storage
  // stays the offline fallback; a failed save never blocks the wizard.
  useEffect(()=>{
    if (!ready || saved || submitting || createdGroup || step>WIZARD_STEPS.length || formData===blank.current || !owner) return;
    const timer=setTimeout(()=>{
      if (owner!==getAuthUserId()) return;
      import('../../../../src/lib/supabase').then(({supabase})=>supabase.rpc('hg_setup_draft_save',
        {p_draft:{step,fields:serverDraftFields(formData,owner)}})).then(({error})=>{
        if (!error) setDraftNotice('Draft Saved To Your Account.');
      }).catch(()=>{});
    },1500);
    return ()=>clearTimeout(timer);
  },[formData,step,ready,saved,submitting,createdGroup,owner]);

  // A name typed before the page finished loading is in the box but not in the
  // form yet. Take it, so Continue works without typing it again.
  const nameRef=useRef(null);
  useEffect(()=>{
    const typed=nameRef.current?.value;
    if (typed) setFormData(old=>old.name?old:{...old,name:typed});
  },[]);

  function clearServerDraft() {
    import('../../../../src/lib/supabase').then(({supabase})=>supabase.rpc('hg_setup_draft_clear')).catch(()=>{});
  }

  function storeSetup(mode) {
    if (!owner || owner!==getAuthUserId() || !ready) return false;
    try {
      previousDraft.current=writeSetup(window.localStorage,owner,previousDraft.current,
        mode==='clear'?null:{operation:submissionTokenRef.current,step,fields:formData,pending:mode==='pending'});
      setStorageError('');
      return true;
    } catch(err) {
      if (err?.message==='Draft Changed. Reload Before Continuing.') {
        setStorageError(err.message);
        return false;
      }
      setStorageError('Draft Storage Is Unavailable On This Device.');
      return mode==='pending'; // Existing submission remains usable in private browsing.
    }
  }
  useEffect(()=>{
    if (!ready || saved || submitting || createdGroup || step>WIZARD_STEPS.length || formData===blank.current) return;
    if (storeSetup('save')) setDraftNotice('Draft Saved On This Device.');
  },[formData,step,ready,saved,submitting,createdGroup,owner]);

  function resumeSetup() {
    if (!saved || saved.pending || owner!==getAuthUserId()) return;
    submissionTokenRef.current=saved.operation;
    const data={...blank.current,...saved.fields};
    data.tables=data.tables.map(t=>({...t,id:makeToken()}));
    setFormData(data);
    setStep(data.name.trim()?saved.step:1);
    setSaved(null);
  }
  function requestDiscardSetup() {
    if (submitting) return;
    setConfirmDiscardOpen(true);
  }
  function discardSetup() {
    setConfirmDiscardOpen(false);
    if (submitting) return;
    if (!storeSetup('clear')) return;
    // While an older draft is being offered, discarding it keeps whatever the
    // host typed before the offer appeared.
    if (!saved) setFormData(blank.current);
    submissionTokenRef.current=makeToken();
    clearServerDraft();
    setStep(1);setSaved(null);setStorageError('');setLogoError(null);setError(null);setTermsAgreed(false);
    setDraftNotice('Draft Discarded.');
  }
  const previewTable=formData.tables_count>1?formData.tables[0]:formData;
  // Same rule the database applies (LISTING_TEXT_NOT_ALLOWED), warned before saving.
  const stakesFields = formData.tables_count > 1 && Array.isArray(formData.tables) ? formData.tables : [formData];
  const privateName = locationProblem(formData.name);
  const privateDetails = locationProblem(formData.description,
    ...stakesFields.map(table => table?.stakes === 'Custom' ? table.custom_stakes : table?.stakes));
  const listingProblem = listingFieldsProblem({ name: formData.name, description: formData.description })
    || (privateName && { field: 'name', problem: privateName })
    || (privateDetails && { field: 'description', problem: privateDetails });
  const roomZone = scheduleTimeZoneForVenue(formData);
  const today = step === 3 ? venueTodayIso(formData) : undefined;
  const scheduleProblem = step === 3 ? setupScheduleProblem(formData) : null;
  const playerPreview=(
    <section id="player-preview" className="cmd-panel p-4 space-y-2 break-words" aria-label="Review Your Listing">
      <h3 className="text-lg font-semibold text-white">Player Preview</h3>
      {formData.cover_photo_url && <img className="w-full h-32 rounded-lg object-cover" src={formData.cover_photo_url} alt="Group Cover"/>}
      {formData.profile_photo_url && <img className="w-16 h-16 rounded-full object-cover" src={formData.profile_photo_url} alt="Group Logo"/>}
      <p>{formData.name || 'Your Group Name'} · {formData.city} {formData.state}</p>
      <p>{formData.visibility==='public'?'Public Listing':'Private Group'} · {formData.requires_approval?'Approval Required':formData.visibility==='public'?'Open Membership':'Private Invitation Required'}</p>
      {formData.visibility==='public' ? <>
        <p>{previewTable?.game_type?.toUpperCase()} · {previewTable?.stakes==='Custom'?previewTable.custom_stakes:previewTable?.stakes} · {formData.max_players} Players</p>
        {formData.recurring && <p>{getScheduleSummary()}</p>}
        {formData.description && <p>{formData.description}</p>}
      </> : <p>Players See Limited Details Until They Join.</p>}
      <p>Players Contact You Directly For The Address. Keep Addresses And Entry Codes Out Of Your Listing.</p>
    </section>
  );

  // Toggle a day in the schedule_days array
  function toggleDay(day) {
    setFormData((prev) => {
      const days = prev.schedule_days.includes(day)
        ? prev.schedule_days.filter((d) => d !== day)
        : [...prev.schedule_days, day];
      return { ...prev, schedule_days: days };
    });
  }

  // Build schedule summary text
  function getScheduleSummary() {
    if (!formData.recurring || formData.schedule_days.length === 0) return '';
    const dayLabels = [...formData.schedule_days]
      .sort(
        (a, b) =>
          DAYS_OF_WEEK.findIndex((d) => d.value === a) -
          DAYS_OF_WEEK.findIndex((d) => d.value === b)
      )
      .map((d) => DAYS_OF_WEEK.find((x) => x.value === d)?.full || d);
    const daysStr =
      dayLabels.length > 1
        ? dayLabels.slice(0, -1).join(', ') + ' & ' + dayLabels[dayLabels.length - 1]
        : dayLabels[0];
    const startStr = formData.start_time
      ? new Date(`2000-01-01T${formData.start_time}`).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        })
      : '';
    const endStr = formData.end_time
      ? new Date(`2000-01-01T${formData.end_time}`).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        })
      : '';
    return `Every ${daysStr}${startStr ? `, ${startStr}` : ''}${endStr ? ` - ${endStr}` : ''}`;
  }

  function updateArea(field, value) {
    // A manual city correction must never keep a pin in another city.
    setFormData(prev => ({ ...prev, [field]: value, approximate_lat: null,
      approximate_lng: null, neighborhood: '', zip_code: '' }));
  }
  function updateField(field, value) {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }

  // Phase 41/audit-fix-B1+B3: gate the Step 2 Continue button so users
  // can't advance with broken Game Setup. Server would reject these too,
  // but failing fast at the step boundary keeps the UX honest.
  function isStep2Valid() {
    const min = Number(formData.min_buyin);
    const max = Number(formData.max_buyin);
    if (formData.min_buyin === '' || !Number.isInteger(min) || min < 0) return false;
    if (!Number.isInteger(Number(formData.max_players)) || formData.max_players < 2 || formData.max_players > 100) return false;
    if (formData.max_buyin === '' || !Number.isInteger(max) || max < min || max > 1000000) return false;
    if (formData.tables_count === 1) {
      if (formData.stakes === 'Custom' && !(formData.custom_stakes || '').trim()) return false;
      return true;
    }
    if (!Array.isArray(formData.tables) || formData.tables.length !== formData.tables_count)
      return false;
    return formData.tables.every(
      (t) =>
        !!t &&
        !!t.game_type &&
        !!t.stakes &&
        (t.stakes !== 'Custom' || (t.custom_stakes || '').trim().length > 0)
    );
  }

  // ── PHASE 17: LOGO UPLOAD HANDLER ─────────────────────────────────
  // Uses the SAME /api/social/upload endpoint Club Commander's
  // ClubPageDashboard and Social Pages use for logo/avatar uploads.
  // Server-side handles auth, file-type/size validation, and writes to
  // the social-media bucket via service role. We just forward the file
  // and store the returned publicUrl.
  async function handleLogoSelected(e,field='profile_photo_url') {
    const file = e.target.files?.[0];
    if (!file || uploadingLogo) return;
    if (!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)) {
      setLogoError('Choose A PNG, JPEG, GIF Or WebP Image.');
      e.target.value='';
      return;
    }

    setUploadingLogo(true);
    setLogoError(null);
    try {
      const token = await getAccessToken();
      if (!token || !owner || owner!==getAuthUserId()) {
        setLogoError('Please Sign In Again Before Uploading');
        setUploadingLogo(false);
        return;
      }

      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'social-pages');
      fd.append('prefix', `home-group-pending-${Date.now()}`);

      // bug-hunt-zero/B-CREATE-LOGO-1: idempotency for the logo upload.
      // A retry of a successful upload creates an orphaned file in the
      // storage bucket. Server can use this header to dedupe.
      const idemKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : 'idem_' + Math.random().toString(36).slice(2) + Date.now().toString(36);

      const res = await fetch('/api/social/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': idemKey,
        },
        body: fd,
      });
      const json = await res.json();

      if (!json.success || !json.url) {
        throw new Error(json.error || 'Upload Failed');
      }

      if (owner!==getAuthUserId() || !json.mimeType?.startsWith('image/') ||
        !json.path?.startsWith('social-pages/'+owner+'/')) throw new Error('Could Not Verify This Image.');
      updateField(field, json.url);
    } catch (err) {
      console.warn('Logo upload failed:', err);
      setLogoError(err?.message || 'Upload Failed - Please Try Again');
    } finally {
      setUploadingLogo(false);
      e.target.value = ''; // Reset so the same file can be re-picked if needed
    }
  }

  async function handleSubmit() {
    if (groupSubmissionLockRef.current || createdGroup) return;
    if (!formData.name.trim()) {
      setError('Please Enter A Group Name');
      return;
    }

    if (!isStep2Valid()) {
      setError('Check The Game Setup Before Creating The Group.');
      setStep(2);
      return;
    }

    const scheduleIssue = setupScheduleProblem(formData);
    if (scheduleIssue) {
      setError(scheduleIssue);
      setStep(3);
      return;
    }
    if (listingProblem) {
      setError(listingProblem.problem);
      setStep(listingProblem.field === 'name' ? 1 : 2);
      return;
    }

    // Phase 17: hard gate - logo upload required before we even call the API.
    // Server will reject anyway, but failing fast here gives a clearer UX.
    if (!formData.profile_photo_url) {
      setError('Please Upload A Logo Before Creating Your Group');
      return;
    }

    groupSubmissionLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const { ensureAuthReady } = await import('../../../../src/lib/authUtils');
      const { supabase: sb } = await import('../../../../src/lib/supabase');
      const authUser = await ensureAuthReady(sb);
      if (!owner || owner!==getAuthUserId() || (authUser && (authUser.id || authUser.user_id)!==owner)) {
        setError('Sign In With The Same Account To Continue.');
        return;
      }
      // Dan-fix/diag-no-redirect (2026-05-12): the PR #491 hard-redirect on
      // null token was the silent submit reset. PageErrorBoundary keys on
      // router.asPath - any router.push remounts the page and wipes form state.
      // Strategy: gather the token best-effort, never redirect from submit,
      // and surface every failure inline + console for diagnosis.
      let token = null;
      try {
        const { getFreshAccessToken } = await import('../../../../src/lib/authUtils');
        token = await getFreshAccessToken();
        console.log(
          '[home-games-create] getFreshAccessToken returned:',
          token ? 'Available' : 'Unavailable'
        );
      } catch {
        token=null; // Retry the existing signed-in account through getAccessToken below.
      }
      if (!token) {
        // Fall back to sync token; might be stale but at least makes the network call
        token = getAccessToken();
        console.warn(
          '[home-games-create] using sync getAccessToken fallback:',
          token ? 'ok' : 'NULL'
        );
      }
      if (!token) {
        setError(
          'Could Not Retrieve Authentication Token. Open DevTools Console For Details, Then Try Again.'
        );
        console.error('[home-games-create] BOTH token paths returned null. Auth state:', {
          hasAuthenticatedUser: !!authUser,
          hasLocalStorage: typeof localStorage !== 'undefined',
        });
        return;
      }

      // Map form fields to API/DB column names.
      // Phase 41/audit-fix-B4: when multi-table, the "default" surfaced on
      // group cards is whatever Table 1 carries - keep it in sync so the rest
      // of the app doesn't show a stale single-table value.
      const isMultiTable =
        formData.tables_count > 1 && Array.isArray(formData.tables) && formData.tables.length > 0;
      const primaryGameType = isMultiTable ? formData.tables[0].game_type : formData.game_type;
      const primaryStakesRaw = isMultiTable ? formData.tables[0].stakes : formData.stakes;
      const primaryCustomStakes = isMultiTable
        ? formData.tables[0].custom_stakes || ''
        : formData.custom_stakes;
      const resolvedStakes = primaryStakesRaw === 'Custom' ? primaryCustomStakes : primaryStakesRaw;
      const payload = {
        name: formData.name.trim(),
        description: formData.description,
        is_private: formData.visibility !== 'public',
        requires_approval: formData.requires_approval,
        city: formData.city.trim(),
        state: formData.state.trim().toUpperCase(),
        timezone: roomZone,
        zip_code: formData.zip_code || undefined,
        latitude: formData.approximate_lng == null ? undefined : formData.approximate_lat ?? undefined,
        longitude: formData.approximate_lat == null ? undefined : formData.approximate_lng ?? undefined,
        default_game_type: primaryGameType,
        default_stakes: resolvedStakes,
        typical_buyin_min: formData.min_buyin,
        typical_buyin_max: formData.max_buyin,
        max_players: formData.max_players,
        typical_day:
          formData.recurring && formData.schedule_days.length > 0
            ? formData.schedule_days.join(',')
            : undefined,
        typical_time: formData.start_time || undefined,
        frequency: formData.recurring ? 'weekly' : undefined,
        profile_photo_url: formData.profile_photo_url, // Phase 17: mandatory logo URL
        cover_photo_url: formData.cover_photo_url || undefined,
        settings: {
          schedule_summary: getScheduleSummary(),
          end_time: formData.end_time || undefined,
          // Phase 41: per-table breakdown when host runs multiple tables.
          // Single-table groups omit the array (top-level default_game_type
          // and default_stakes already capture the same info).
          tables_count: formData.tables_count,
          tables:
            formData.tables_count > 1
              ? formData.tables.map((t) => ({
                  game_type: t.game_type,
                  stakes: t.stakes === 'Custom' ? t.custom_stakes || '' : t.stakes,
                }))
              : undefined,
          // Dan-fix/tournaments: persist host's tournament schedule into
          // commander_home_groups.settings.tournaments. Validate every row
          // before launching to avoid losing draft rows. Coerce numeric
          // inputs to numbers; leave entries_cap null when blank = unlimited.
          schedules_tournaments: !!formData.schedules_tournaments,
          tournaments:
            formData.schedules_tournaments &&
            Array.isArray(formData.tournaments) &&
            formData.tournaments.length > 0
              ? formData.tournaments
                  .filter((t) => t && typeof t.name === 'string' && t.name.trim().length > 0)
                  .map((t) => ({
                    name: t.name.trim().slice(0, 120),
                    buy_in: Number(t.buy_in),
                    starting_stack: Number(t.starting_stack) || 0,
                    structure: t.structure || 'standard',
                    scheduled_date: t.scheduled_date || null,
                    scheduled_time: t.scheduled_time || null,
                    entries_cap:
                      t.entries_cap === '' || t.entries_cap == null
                        ? null
                        : Number(t.entries_cap) || null,
                    // 2026-07-25 audit fix: the Recurring Tournament toggle's
                    // recurring/recurring_days were collected but silently
                    // dropped here - persist the host's intent so it isn't
                    // lost. NOTE: server-side generation of recurring
                    // instances from these fields is future work; today only
                    // rows with a scheduled_date become real events.
                    recurring: !!t.recurring,
                    recurring_days:
                      t.recurring && Array.isArray(t.recurring_days)
                        ? t.recurring_days
                        : [],
                  }))
              : undefined,
        },
      };

      console.log('[home-games-create] About to POST to /api/commander/home-games/groups', {
        payloadKeys: Object.keys(payload),
        tokenLen: token ? token.length : 0,
      });
      // Record the Host Terms first: the database refuses a new group without
      // the current version (HOST_TERMS_REQUIRED).
      if (!termsAgreed) {
        setError('Agree To The Host Terms To Launch Your Game.');
        setStep(6);
        return;
      }
      try {
        await acceptHomeGameTerms(sb, 'host');
      } catch (termsErr) {
        setError(trustErrorMessage(termsErr) || 'Your Host Terms Agreement Was Not Recorded. Try Again.');
        return;
      }
      if (owner!==getAuthUserId() || !storeSetup('pending')) {
        setError('Your Session Or Draft Changed. Reload And Check Your Dashboard Before Retrying.');
        return;
      }
      let res;
      try {
        res = await fetch('/api/commander/home-games/groups', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Idempotency-Key': submissionTokenRef.current,
          },
          body: JSON.stringify(payload),
        });
        console.log('[home-games-create] fetch returned:', {
          status: res.status,
          ok: res.ok,
          url: res.url,
        });
      } catch (fetchErr) {
        console.error('[home-games-create] fetch threw:', fetchErr);
        // A lost response can follow a committed group. Leave the wizard and
        // offer dashboard readback, keeping the original operation identity.
        setStep(RESULT_STEP);
        return;
      }

      // Only an explicit validation/access rejection establishes no save.
      // Conflicts, throttling and server failures can have unknown outcomes.
      if ([400, 401, 403, 404, 422].includes(res.status)) {
        submissionTokenRef.current = makeToken();
      } else if (!res.ok) {
        setStep(RESULT_STEP);
        return;
      }

      // Phase 41/audit-fix-B8: surface the server's error message when present,
      // not a generic "Connection error" that hides 400s from the user.
      if (!res.ok) {
        let serverMsg = '';
        let errBody = null;
        try {
          errBody = await res.json();
          serverMsg =
            errBody?.error?.message ||
            (typeof errBody?.error === 'string' ? errBody.error : '') ||
            errBody?.message ||
            '';
        } catch (_) {
          /* not JSON */
        }
        // Trust refusals get their plain message and the step that fixes them.
        const trustCode = trustErrorCode(errBody) || trustErrorCode(serverMsg);
        if (trustCode === 'HOST_TERMS_REQUIRED') { setTermsAgreed(false); setStep(6); }
        else if (trustCode === 'LISTING_TEXT_NOT_ALLOWED') setStep(2);
        else if (trustCode === 'HOST_VERIFICATION_REQUIRED') setStep(4);
        if (trustCode === 'FEATURE_PAUSED') throw new Error(pausedMessage('new_groups'));
        throw new Error((trustCode && (trustErrorMessage(errBody) || trustErrorMessage(serverMsg))) || serverMsg || `Request Failed (${res.status})`);
      }
      let data;
      try {
        data = await res.json();
      } catch {
        setStep(RESULT_STEP);
        return;
      }

      if (typeof data?.group?.id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.group.id)) {
        submissionTokenRef.current = makeToken();
        setCreatedGroup(data.group);
        if (formData.first_date) setShowFirstGameForm(true);
        storeSetup('clear');
        clearServerDraft();

        // The commander-groups API auto-creates the linked social_pages
        // row via trg_autocreate_home_group_social_page and attaches it
        // to the response as `group.social_page`. Historical code here
        // did a second POST to /api/social/pages which produced an
        // orphan (non-linked) duplicate page - that's been removed.
        if (data.group && data.group.social_page) {
          setCreatedSocialPage(data.group.social_page);
        }

        // Dan-fix/tournaments-wiring: create each planned tournament as a
        // real commander_home_games row via rpc_hg_create_tournament. The
        // jsonb shadow in commander_home_groups.settings.tournaments stays
        // as the host's original schedule-at-signup; these rows are the
        // canonical event surface for RSVPs, public pages, and host
        // management.
        //
        // Group creation and each tournament are separate persisted operations.
        // Report unconfirmed writes and undated plans visibly; never rerun a
        // possibly committed occurrence from this wizard.
        if (
          formData.schedules_tournaments &&
          Array.isArray(formData.tournaments) &&
          formData.tournaments.length > 0 &&
          data.group?.id
        ) {
          try {
            setTournamentPublication(await publishPlannedHomeGameTournaments(sb, data.group.id, formData.tournaments));
          } catch {
            setTournamentPublication({ confirmed: [], unconfirmed: formData.tournaments.filter((plan) => plan?.name), unscheduled: [] });
          }
        }

        setStep(RESULT_STEP);
      } else {
        // Unknown acknowledgement: keep operation identity, offer persisted
        // dashboard readback, and never announce a group we cannot identify.
        setStep(RESULT_STEP);
      }
    } catch (err) {
      // Phase 41/audit-fix-B8: keep the specific message when we have one;
      // fall back to generic only on true network errors (no message).
      setError(err && err.message ? err.message : 'Connection Error. Please Try Again.');
    } finally {
      groupSubmissionLockRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Create Home Game"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page" data-pnm-home-games="true" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* #SMARTERDESIGN page image header (2026-11-28). It replaces the
            viewport-fixed bar and 80px spacer of 2026-05-12 (header-pin-v2 /
            header-overlap): the image header scrolls with the page like every
            other #SMARTERDESIGN page, and the step progress sits directly
            under it, so nothing is pinned over the form. */}
        <div className="cmd-back-row">
          <button className="cmd-back-link"
            type="button"
            onClick={() => router.back()}
            aria-label="Back"
            >
            <ArrowLeft className="w-5 h-5 text-[#BDD0E2]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-full">
          <div className="max-w-2xl mx-auto px-4 py-4 sm:py-5 flex items-center gap-3">
            <div className="min-w-0">
              <h1>{tx('hg_create_title', 'Host A Home Game')}</h1>
              <p className="text-sm">
                {step <= WIZARD_STEPS.length ? `Step ${step} Of ${WIZARD_STEPS.length} · ${WIZARD_STEPS[step-1]}` : tx('hg_create_schedule_first', 'Schedule First Game')}
              </p>
            </div>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="max-w-2xl mx-auto px-4 mb-2" role="progressbar" aria-label="Setup Progress" aria-valuemin={1} aria-valuemax={WIZARD_STEPS.length} aria-valuenow={Math.min(step, WIZARD_STEPS.length)} aria-valuetext={WIZARD_STEPS[Math.min(step, WIZARD_STEPS.length)-1]}>
          <div className="flex gap-1">
            {WIZARD_STEPS.map((_, i) => i + 1).map((s) => (
              <div
                key={s}
                className={`flex-1 h-1 rounded-full ${s <= step ? 'bg-[#22D3EE]' : 'bg-[#445E77]'}`}
              />
            ))}
          </div>
        </div>

        {/* ── Club Commander Home Games - Unified Signup Banner ──
            Shown identically whether the user arrived from Poker Near Me,
            Social Pages, or Club Commander. The `from` query param (set by
            the redirect links in each entry port) is surfaced as a small
            badge so the user sees continuity, not a cold cut-over.

            Dan-fix/banner-existing-host (2026-05-11): only show the
            "Signup complete / first home game" copy when the user is
            genuinely new to hosting (existingGroupCount === 0). Existing
            hosts who already have 1+ groups get a different, non-misleading
            banner. While we're still checking (existingGroupCount === null)
            we show nothing to avoid a flash of misleading copy. */}
        {step === 1 && existingGroupCount === 0 && (
          <div className="max-w-2xl mx-auto px-4 pt-4">
            <div className="rounded-lg border border-[#22D3EE]/30 bg-[#0F1C32] p-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-md bg-[#22D3EE]/10 flex items-center justify-center">
                  <Home className="w-5 h-5 text-[#22D3EE]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-semibold text-white">
                      Your Club Commander Home Games Host Account Is Active
                    </h2>
                    {(() => {
                      const from = router?.query?.from;
                      if (!from) return null;
                      const label =
                        from === 'social_pages'
                          ? 'Via Social Pages'
                          : from === 'poker_near_me'
                            ? 'Via Poker Near Me'
                            : from === 'club_commander'
                              ? 'Via Club Commander'
                              : null;
                      if (!label) return null;
                      return (
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#22D3EE] bg-[#22D3EE]/10 px-2 py-0.5 rounded-full border border-[#22D3EE]/30">
                          {label}
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-sm text-[#A9BDD1] mt-1">
                    Signup Complete. Let's Create Your First Home Game - These {WIZARD_STEPS.length} Steps Cover
                    Your Group Details, Location, And Schedule. The Same Flow No Matter Where You
                    Started.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dan-fix/banner-existing-host (2026-05-11): existing-host banner.
            Shown to users who already have 1+ home groups. Honest about what
            this flow does - creates an additional home game, no "signup
            complete" misnomer. Links back to their existing groups list so
            they can manage what they already have instead of starting over. */}
        {step === 1 && existingGroupCount !== null && existingGroupCount > 0 && (
          <div className="max-w-2xl mx-auto px-4 pt-4">
            <div className="rounded-lg border border-[#22D3EE]/30 bg-[#0F1C32] p-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-md bg-[#22D3EE]/10 flex items-center justify-center">
                  <Plus className="w-5 h-5 text-[#22D3EE]" />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-white">Add Another Home Game</h2>
                  <p className="text-sm text-[#A9BDD1] mt-1">
                    You Already host{' '}
                    {existingGroupCount === 1
                      ? '1 Home Group'
                      : `${existingGroupCount} Home Groups`}
                    . These {WIZARD_STEPS.length} Steps Create A New Group With Its Own Location,
                    Schedule, And Members.{' '}
                    <button
                      type="button"
                      onClick={() => router.push('/hub/commander/home-games')}
                      className="text-[#22D3EE] hover:underline"
                    >
                      Or Manage Your Existing Groups
                    </button>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Form Content */}
        <main className="max-w-2xl mx-auto px-4 py-6">
          <div className="flex justify-end mb-4">
            <PlayerLocaleSwitcher />
          </div>
          {/* Dan-fix/error-visibility (2026-05-11): wrap the error banner with
              a ref so handleSubmit can scrollIntoView on failure. On step 3 the
              error renders at the top of <main> but the user is typically
              scrolled near the bottom (where the Create button lives) and
              never sees the failure. */}
          {error && (
            <div
              ref={errorRef}
              className="mb-4 p-3 bg-[#EF4444]/10 border border-[#EF4444]/40 rounded-lg"
              role="alert"
            >
              <p className="text-sm font-semibold text-[#EF4444]">Submission Failed</p>
              <p className="text-sm text-[#FCA5A5] mt-1">{error}</p>
            </div>
          )}

          {step<=WIZARD_STEPS.length && <section className="cmd-panel p-4 mb-4 space-y-3" aria-label="Setup Checklist">
            <h2 className="font-semibold text-white">{tx('hg_create_checklist_title', 'Setup Checklist')}</h2>
            {saved ? <>
              <p>{saved.pending?'Creation Not Confirmed. Check Your Dashboard Before Starting Over.':(saved.fromServer?'Resume The Setup Draft From Your Account?':'Resume Your Setup Draft?')} · {new Date(saved.savedAt).toLocaleString()}</p>
              {saved.pending ? <a className="cmd-btn cmd-btn-primary" href="/hub/commander/home-games">Review My Home Games</a> :
                <button type="button" className="cmd-btn cmd-btn-primary" onClick={resumeSetup}>{tx('hg_create_resume_draft', 'Resume Draft')}</button>}
            </> : <>
              <p>{formData.name.trim()?'Name Ready':'Add Name'} · {step>=2 && isStep2Valid()?'Game Setup Ready':'Review Game Setup'} · {formData.profile_photo_url?'Logo Ready':'Upload Logo'}</p>
              <button className="cmd-btn cmd-btn-secondary" type="button" aria-expanded={previewOpen} onClick={()=>setPreviewOpen(!previewOpen)}>
                {previewOpen?'Hide Preview':'Preview As A Player'}
              </button>
              {previewOpen && step<6 && playerPreview}
              {previewOpen && step===6 && <a className="cmd-btn" href="#player-preview">View Preview Below</a>}
            </>}
            {owner && <p className="text-sm text-[#BDD0E2]">Drafts Save On This Device And To Your Account, So You Can Finish On Another Device. Street Addresses Are Never Saved In A Draft. Avoid Private Details In Names.</p>}
            {(saved || (owner && formData!==blank.current)) && <button type="button" disabled={submitting || uploadingLogo} className="cmd-btn cmd-btn-secondary" onClick={requestDiscardSetup}>{tx('hg_create_discard_draft', 'Discard Draft')}</button>}
            {confirmDiscardOpen && (
              <div role="dialog" aria-modal="true" aria-label="Confirm Discard Draft" className="rounded-xl border border-[#EF4444]/40 bg-[#0A1829] p-4 space-y-3">
                <p className="text-sm font-medium text-[#F2F7FF]">Discard This Local Setup Draft? This Does Not Delete Any Created Group.</p>
                <div className="flex gap-2">
                  <button type="button" className="cmd-btn cmd-btn-secondary flex-1" onClick={() => setConfirmDiscardOpen(false)}>Cancel</button>
                  <button type="button" className="cmd-btn cmd-btn-danger flex-1" onClick={discardSetup}>Confirm Discard</button>
                </div>
              </div>
            )}
            {storageError ? <p role="alert">{storageError}</p> : draftNotice && <p role="status">{draftNotice}</p>}
          </section>}

          {step <= WIZARD_STEPS.length && !saved && <LocalPlayersWaiting city={formData.city} state={formData.state} />}

          {/* Step 1: Basic Info */}
          {step === 1 && !saved && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Home className="w-5 h-5 text-[#22D3EE]" />
                  {tx('hg_create_name_heading', 'Name Your Game')}
                </h2>
                <div className="flex flex-wrap gap-2">
                  <a href="/hub/home-games/host-guide" target="_blank" rel="noreferrer" className="cmd-btn cmd-btn-secondary">{tx('hg_create_host_guide', 'Host Guide')}</a>
                  <a href="/club-commander/home-game-templates" target="_blank" rel="noreferrer" className="cmd-btn cmd-btn-secondary">{tx('hg_create_templates', 'Rules And Invite Templates')}</a>
                </div>

                {formData.tables_count === 1 && (
                  <HomeGameAdImport key={submissionTokenRef.current} stakesOptions={STAKES_OPTIONS} values={formData} onApply={fields => {
                    setFormData(previous => ({ ...previous, ...fields }));
                    setTermsAgreed(false);
                  }}/>
                )}
                <div>
                  <label className="block text-sm font-medium text-white mb-2">Group Name *</label>
                  <input
                    type="text"
                    ref={nameRef}
                    maxLength={100} value={formData.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Friday Night Poker Club"
                    className="cmd-input w-full h-12 px-4"
                  />
                </div>
                {listingProblem?.field==='name' && <p role="alert" className="text-sm text-[#FECACA]">{listingProblem.problem}</p>}
              </div>

              <button
                onClick={() => setStep(2)}
                disabled={!formData.name.trim() || listingProblem?.field==='name'}
                className="cmd-btn cmd-btn-primary w-full h-12 transition-colors disabled:opacity-50"
              >
                Continue
              </button>
            </div>
          )}

          {/* Step 2: Game Setup */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white">Describe Your Game</h2>
                <div>
                  <label className="block text-sm font-medium text-white mb-2">Description</label>
                  <textarea
                    maxLength={2000} value={formData.description}
                    onChange={(e) => updateField('description', e.target.value)}
                    placeholder="Tell Players About Your Game..."
                    rows={3}
                    className="cmd-input w-full px-4 py-3 resize-none"
                  />
                </div>
                {listingProblem && <p role="alert" className="text-sm text-[#FECACA]">{listingProblem.problem}</p>}
                <PaymentWordingWarning texts={[formData.name, formData.description]} />
              </div>
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-[#86DAFF]" />
                  Game Setup
                </h2>

                {/* Phase 41: Number-of-tables selector. Single table keeps the
                    legacy single-game flow; multi-table reveals a per-table
                    editor below where each table picks its own game/stakes. */}
                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Number Of Tables Running
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setFormData((prev) => {
                            // Phase 41/audit-fix-B2/B5: stable IDs for React keys (prevents
                            // focus-jump and state-bleed when array length shrinks). Existing
                            // rows are preserved; only new slots get a fresh ID.
                            const makeId = () =>
                              typeof crypto !== 'undefined' && crypto.randomUUID
                                ? crypto.randomUUID()
                                : 'tbl_' +
                                  Math.random().toString(36).slice(2) +
                                  Date.now().toString(36);
                            const nextTables =
                              n > 1
                                ? Array.from(
                                    { length: n },
                                    (_, i) =>
                                      prev.tables[i] || {
                                        id: makeId(),
                                        game_type: i === 0 ? prev.game_type : 'nlhe',
                                        stakes: i === 0 ? prev.stakes : '$1/$2',
                                        custom_stakes: '',
                                      }
                                  )
                                : [];
                            return { ...prev, tables_count: n, tables: nextTables };
                          });
                        }}
                        className={`flex-1 min-w-[44px] h-10 rounded-lg border font-medium transition-colors ${
                          formData.tables_count === n
                            ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                            : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-[#9FB3C8] mt-2">
                    {formData.tables_count === 1
                      ? 'Single Table - Pick The Game Type And Stakes Below.'
                      : `Running ${formData.tables_count} Tables - Set The Game Type And Stakes For Each Table Below.`}
                  </p>
                  {formData.tables_count > 1 && (
                    <p className="text-[10px] text-[#9FB3C8]/70 mt-1 italic">
                      Tip: Reducing The Count Will Discard The Higher-Numbered Tables' Settings.
                    </p>
                  )}
                </div>

                {formData.tables_count === 1 && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-white mb-2">Game Type</label>
                      <div className="grid grid-cols-2 gap-2">
                        {GAME_TYPES.map(({ value, label }) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => updateField('game_type', value)}
                            className={`p-3 rounded-lg border text-sm font-medium transition-colors ${
                              formData.game_type === value
                                ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                                : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-white mb-2">Stakes</label>
                      <div className="grid grid-cols-4 gap-2">
                        {STAKES_OPTIONS.map((stake) => (
                          <button
                            key={stake}
                            type="button"
                            onClick={() => updateField('stakes', stake)}
                            className={`p-2 rounded-lg border text-sm font-medium transition-colors ${
                              formData.stakes === stake
                                ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                                : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                            }`}
                          >
                            {stake}
                          </button>
                        ))}
                      </div>
                      {formData.stakes === 'Custom' && (
                        <input
                          type="text"
                          maxLength={40} value={formData.custom_stakes}
                          onChange={(e) => updateField('custom_stakes', e.target.value)}
                          placeholder="$2/$5/$10"
                          className="cmd-input mt-2 w-full h-10 px-4"
                        />
                      )}
                    </div>
                  </>
                )}

                {formData.tables_count > 1 && (
                  <div className="space-y-3">
                    {formData.tables.map((tbl, idx) => (
                      <div
                        key={tbl.id || `tbl-fallback-${idx}`}
                        className="p-4 rounded-lg border border-[#445E77]/40 bg-[#0D192E] space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-[#22D3EE]">
                            Table {idx + 1}
                          </span>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#A9BDD1] mb-1.5">
                            Game Type
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {GAME_TYPES.map(({ value, label }) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() => {
                                  setFormData((prev) => {
                                    const next = [...prev.tables];
                                    next[idx] = { ...next[idx], game_type: value };
                                    return { ...prev, tables: next };
                                  });
                                }}
                                className={`p-2.5 rounded-lg border text-xs font-medium transition-colors ${
                                  tbl.game_type === value
                                    ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                                    : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#A9BDD1] mb-1.5">
                            Stakes
                          </label>
                          <div className="grid grid-cols-4 gap-2">
                            {STAKES_OPTIONS.map((stake) => (
                              <button
                                key={stake}
                                type="button"
                                onClick={() => {
                                  setFormData((prev) => {
                                    const next = [...prev.tables];
                                    next[idx] = { ...next[idx], stakes: stake };
                                    return { ...prev, tables: next };
                                  });
                                }}
                                className={`p-2 rounded-lg border text-xs font-medium transition-colors ${
                                  tbl.stakes === stake
                                    ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                                    : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                                }`}
                              >
                                {stake}
                              </button>
                            ))}
                          </div>
                          {tbl.stakes === 'Custom' && (
                            <input
                              type="text"
                              maxLength={40} value={tbl.custom_stakes || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormData((prev) => {
                                  const next = [...prev.tables];
                                  next[idx] = { ...next[idx], custom_stakes: val };
                                  return { ...prev, tables: next };
                                });
                              }}
                              placeholder="$2/$5/$10"
                              className="cmd-input mt-2 w-full h-9 px-4 text-sm"
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    {/* Dan-fix/dollar-prefix-overlap (2026-05-12): removed DollarSign icon (was overlapping value text) */}
                    <label className="block text-sm font-medium text-white mb-2">Min Buy-In</label>
                    <input
                      type="number"
                      min="0" max="1000000" step="1" value={formData.min_buyin}
                      onChange={(e) => updateField('min_buyin', e.target.value === '' ? '' : Number(e.target.value))}
                      className="cmd-input w-full h-10 px-4"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-white mb-2">Max Buy-In</label>
                    <input
                      type="number"
                      min="0" max="1000000" step="1" value={formData.max_buyin}
                      onChange={(e) => updateField('max_buyin', e.target.value === '' ? '' : Number(e.target.value))}
                      className="cmd-input w-full h-10 px-4"
                    />
                  </div>
                </div>

                {!isStep2Valid() && <p role="status" className="text-sm text-[#BDD0E2]">Check Table Stakes And Seats. Use Whole Buy-Ins From 0 To 1,000,000 With A Maximum At Least As High As The Minimum.</p>}
                <div>
                  <label htmlFor="home-setup-capacity" className="block text-sm font-medium text-white mb-2">Max Players</label>
                  <input id="home-setup-capacity" className="cmd-input mb-2 w-full" type="number" min="2" max="100" step="1"
                    value={formData.max_players} onChange={e => updateField('max_players', e.target.value === '' ? '' : Number(e.target.value))}/>
                  <div className="flex gap-2">
                    {[6, 8, 9, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        aria-pressed={formData.max_players === num} onClick={() => updateField('max_players', num)}
                        className={`flex-1 h-10 rounded-lg border font-medium transition-colors ${
                          formData.max_players === num
                            ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#22D3EE]'
                            : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-[#22D3EE]" />
                  Group Logo <span className="text-xs font-normal text-[#22D3EE]">· Required</span>
                </h2>
                <p className="text-sm text-[#A9BDD1]">
                  Upload A Logo That Represents Your Home Game. This Appears On Your Public Page, In
                  Push Notifications To Followers, And Across Poker Near Me / Daily Tournaments When
                  Your Games Surface There. A Real Image Is Required Before You Can Finish Creating
                  Your Group.
                </p>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleLogoSelected}
                />

                {!formData.profile_photo_url ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      disabled={uploadingLogo || submitting}
                      className="cmd-btn cmd-btn-secondary w-full h-14 flex items-center justify-center gap-2 border-dashed border-2 border-[#22D3EE]/50 hover:border-[#22D3EE] transition-colors"
                    >
                      {uploadingLogo ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" />
                          <span>Uploading…</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-5 h-5 text-[#22D3EE]" />
                          <span>Choose Logo Image</span>
                        </>
                      )}
                    </button>
                    <div>
                      <p className="text-xs text-[#9FB3C8] mb-2">Or Pick A Built-In Club Emblem To Launch Faster:</p>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {BUILT_IN_EMBLEMS.map((emblem) => (
                          <button
                            key={emblem.key}
                            type="button"
                            disabled={uploadingLogo || submitting}
                            onClick={() => setFormData((prev) => ({ ...prev, profile_photo_url: emblem.dataUrl }))}
                            className="p-2 rounded-lg border border-[#445E77] bg-[#0D192E] hover:border-[#86DAFF] flex flex-col items-center gap-1 min-h-[44px]"
                          >
                            <img src={emblem.dataUrl} alt={emblem.label} width={40} height={40} className="rounded" />
                            <span className="text-[11px] text-[#E2E8F0] leading-tight">{emblem.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-[#9FB3C8] mb-2">Quick Game Presets:</p>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_GAME_PRESETS.map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            disabled={submitting}
                            onClick={() => setFormData((prev) => ({
                              ...prev,
                              default_game_type: preset.gameType,
                              default_stakes: preset.stakes,
                              typical_buyin_min: preset.buyinMin,
                              typical_buyin_max: preset.buyinMax,
                              max_players: preset.maxPlayers,
                            }))}
                            className="cmd-btn cmd-btn-secondary px-3 min-h-[44px] text-xs"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-[#0D192E] rounded-lg border border-[#86DAFF]/40 flex items-center gap-3">
                    <img
                      src={formData.profile_photo_url}
                      alt="Group Logo Preview"
                      style={{
                        width: 56,
                        height: 56,
                        objectFit: 'cover',
                        borderRadius: 8,
                        flexShrink: 0,
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#86DAFF] flex items-center gap-1.5">
                        <Check className="w-4 h-4" />
                        Logo Uploaded
                      </p>
                      <p className="text-xs text-[#9FB3C8] truncate">
                        Click Replace To Pick A Different Image
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      disabled={uploadingLogo || submitting}
                      className="cmd-btn cmd-btn-secondary h-9 px-3 text-xs flex items-center gap-1.5 flex-shrink-0"
                    >
                      {uploadingLogo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      Replace
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-white font-semibold">Cover Photo (Optional)</h3>
                  <p className="text-sm text-[#BDD0E2]">Uploaded Images Are Public. Keep Addresses, Faces And Entry Codes Out Of Photos.</p>
                  <input ref={coverInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden
                    onChange={e=>handleLogoSelected(e,'cover_photo_url')}/>
                  <button type="button" disabled={uploadingLogo || submitting} className="cmd-btn cmd-btn-secondary w-full"
                    onClick={()=>coverInputRef.current?.click()}>{formData.cover_photo_url?'Replace Cover':'Choose Cover Image'}</button>
                  {formData.cover_photo_url && <button type="button" disabled={uploadingLogo || submitting}
                    onClick={()=>updateField('cover_photo_url','')} className="cmd-btn cmd-btn-secondary w-full">Omit Cover</button>}
                </div>
                {logoError && (
                  <div className="p-3 bg-[#EF4444]/10 rounded-lg border border-[#EF4444]/40 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-[#9ACCFF] mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-[#FECACA]">{logoError}</p>
                  </div>
                )}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setStep(1)}
                  className="cmd-btn cmd-btn-secondary flex-1 h-12 transition-colors"
                >
                  Back
                </button>
                <button
                  onClick={() => setStep(3)}
                  disabled={!isStep2Valid() || !!listingProblem}
                  title={isStep2Valid() ? '' : 'Fix The Highlighted Fields To Continue'}
                  className="cmd-btn cmd-btn-primary flex-1 h-12 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Location & Schedule */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#9ACCFF]" />
                  Approximate Location
                </h2>
                <div className="p-3 bg-[#0D192E] rounded-lg border border-[#445E77]/40 flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-[#EF4444] mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-sm text-[#A9BDD1]">
                      Set A General Area Only. Players Contact You Directly For The Address.
                    </p>
                    {formData.neighborhood && (
                      <p className="text-sm text-[#22D3EE] mt-1 font-medium">
                        Selected Area: {formData.neighborhood}
                        {formData.city ? `, ${formData.city}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                <LeafletLocationPicker
                  value={{ city: formData.city, state: formData.state, lat: formData.approximate_lat, lng: formData.approximate_lng, zipCode: formData.zip_code, neighborhood: formData.neighborhood }}
                  onChange={(loc) => {
                    setFormData(prev => ({
                      ...prev, city: loc.city ?? prev.city, state: loc.state ?? prev.state,
                      approximate_lat: loc.lat ?? null, approximate_lng: loc.lng ?? null,
                      neighborhood: loc.neighborhood || '', zip_code: loc.zipCode || '',
                    }));
                  }}
                  approximateOnly={true}
                  height={350}
                />

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm text-white">City
                    <input type="text" maxLength={80} value={formData.city} autoComplete="address-level2"
                      onChange={e => updateArea('city', e.target.value)}
                      placeholder="Las Vegas" className="cmd-input mt-1 min-h-11 w-full"/>
                  </label>
                  <label className="block text-sm text-white">State
                    <input type="text" value={formData.state} maxLength={2} autoComplete="address-level1"
                      onChange={e => updateArea('state', e.target.value.toUpperCase())}
                      placeholder="NV" className="cmd-input mt-1 min-h-11 w-full uppercase"/>
                  </label>
                </div>
                <label className="block text-sm text-white">Room Time Zone
                  <select className="cmd-input mt-1 min-h-11 w-full" value={formData.timezone}
                    onChange={e => updateField('timezone', e.target.value)}>
                    <option value="">Automatic · {scheduleTimeZoneForVenue({ state: formData.state })}</option>
                    {[...new Set([...US_SCHEDULE_TIME_ZONES, ...Object.values(US_STATE_TIME_ZONES), roomZone])].map(zone =>
                      <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
                  </select>
                </label>
                <p className="text-sm text-[#BDD0E2]">All Game And Tournament Times Use {roomZone}. Confirm The Zone If Your State Has More Than One.</p>
              </div>

              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[#5AA9FF]" />
                  Schedule
                </h2>

                <div className="flex items-center justify-between p-4 bg-[#0D192E] rounded-lg">
                  <div>
                    <p className="font-medium text-white">Recurring Game</p>
                    <p className="text-sm text-[#9FB3C8]">Set A Regular Schedule</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Recurring Game" aria-pressed={formData.recurring}
                    onClick={() => updateField('recurring', !formData.recurring)}
                    className={`w-12 h-6 rounded-full transition-colors ${
                      formData.recurring ? 'bg-[#22D3EE]' : 'bg-[#445E77]'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${
                        formData.recurring ? 'translate-x-6' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <label className="block text-sm">First Game Date (Optional)
                  <input type="date" min={today} value={formData.first_date} onChange={e=>updateField('first_date',e.target.value)}
                    className="cmd-input w-full h-12 mt-1 px-4"/>
                </label>
                <p className="text-sm text-[#BDD0E2]">For Occasional Games, Leave Recurring Off. Review And Publish Your First Date After Creating The Group.</p>
                {!formData.recurring && formData.first_date && <label className="block text-sm">First Game Start Time
                  <input type="time" className="cmd-input mt-1 min-h-11 w-full" value={formData.start_time}
                    onChange={e => updateField('start_time', e.target.value)}/>
                </label>}
                {formData.recurring && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-white mb-2">
                        Game Days (Select All That Apply)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {DAYS_OF_WEEK.map(({ value, label }) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={formData.schedule_days.includes(value)} onClick={() => toggleDay(value)}
                            className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-all ${
                              formData.schedule_days.includes(value)
                                ? 'border-[#5AA9FF] bg-[#5AA9FF]/15 text-[#AADBFF] shadow-[0_0_8px_rgba(90, 169, 255,0.2)]'
                                : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-white mb-2">
                          Start Time
                        </label>
                        <input
                          type="time"
                          value={formData.start_time}
                          onChange={(e) => updateField('start_time', e.target.value)}
                          className="cmd-input w-full h-10 px-4"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-white mb-2">
                          End Time (Optional)
                        </label>
                        <input
                          type="time"
                          value={formData.end_time}
                          onChange={(e) => updateField('end_time', e.target.value)}
                          className="cmd-input w-full h-10 px-4"
                        />
                      </div>
                    </div>
                    {getScheduleSummary() && (
                      <div className="p-3 bg-[#5AA9FF]/10 rounded-lg border border-[#5AA9FF]/25 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#AADBFF]" />
                        <span className="text-sm text-[#AADBFF] font-medium">
                          {getScheduleSummary()}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Dan-fix/tournaments: Schedule Tournaments panel.
                  Yes/No toggle. When on, host adds one or more tournaments
                  with name/buy-in/starting stack/structure/date+time/cap.
                  Persists to settings.tournaments as an array of objects. */}
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#22D3EE]" />
                  Schedule Tournaments
                  <span className="text-xs font-normal text-[#9FB3C8]">· Optional</span>
                </h2>

                <p className="text-sm text-[#BDD0E2]">Schedule One Game Per Date. Leave A Tournament Date Blank To Save It As A Plan. Recurring Days Are Preferences Only.</p>
                <div className="flex items-center justify-between p-4 bg-[#0D192E] rounded-lg">
                  <div>
                    <p className="font-medium text-white">Tournaments?</p>
                    <p className="text-sm text-[#9FB3C8]">
                      Run Scheduled Tournaments At This Home Game
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Schedule Tournaments" aria-pressed={formData.schedules_tournaments}
                    onClick={() => {
                      const next = !formData.schedules_tournaments;
                      updateField('schedules_tournaments', next);
                      // Seed an empty tournament row when turning on so the
                      // host doesn't see an empty panel + no obvious action.
                      if (next && (!formData.tournaments || formData.tournaments.length === 0)) {
                        updateField('tournaments', [
                          {
                            name: '',
                            buy_in: '',
                            starting_stack: '',
                            structure: 'standard',
                            scheduled_date: '',
                            scheduled_time: formData.start_time || '19:00',
                            entries_cap: '',
                            recurring: false,
                            recurring_days: [],
                          },
                        ]);
                      }
                    }}
                    className={`w-12 h-6 rounded-full transition-colors ${formData.schedules_tournaments ? 'bg-[#22D3EE]' : 'bg-[#445E77]'}`}
                  >
                    <div
                      className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${formData.schedules_tournaments ? 'translate-x-6' : 'translate-x-0.5'}`}
                    />
                  </button>
                </div>

                {formData.schedules_tournaments && Array.isArray(formData.tournaments) && (
                  <div className="space-y-4">
                    {formData.tournaments.map((t, idx) => (
                      <div
                        key={idx}
                        className="p-4 bg-[#0D192E] rounded-lg border border-[#445E77]/40 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="font-medium text-white">Tournament {idx + 1}</p>
                          {formData.tournaments.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                updateField(
                                  'tournaments',
                                  formData.tournaments.filter((_, i) => i !== idx)
                                );
                              }}
                              className="text-xs text-[#EF4444] hover:text-[#22D3EE]"
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-white mb-1">
                            Tournament Name
                          </label>
                          <input
                            type="text"
                            value={t.name}
                            onChange={(e) => {
                              const arr = [...formData.tournaments];
                              arr[idx] = { ...arr[idx], name: e.target.value };
                              updateField('tournaments', arr);
                            }}
                            placeholder="Friday Night Freezeout"
                            maxLength={120}
                            className="cmd-input w-full h-10 px-4"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-sm font-medium text-white mb-1">
                              Buy-In ($) · Enter 0 For Free
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={t.buy_in}
                              onChange={(e) => {
                                const arr = [...formData.tournaments];
                                arr[idx] = { ...arr[idx], buy_in: e.target.value };
                                updateField('tournaments', arr);
                              }}
                              placeholder="100"
                              className="cmd-input w-full h-10 px-4"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-white mb-1">
                              Starting Stack
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={t.starting_stack}
                              onChange={(e) => {
                                const arr = [...formData.tournaments];
                                arr[idx] = { ...arr[idx], starting_stack: e.target.value };
                                updateField('tournaments', arr);
                              }}
                              placeholder="15000"
                              className="cmd-input w-full h-10 px-4"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-white mb-1">
                            Blind Structure
                          </label>
                          <select
                            value={t.structure}
                            onChange={(e) => {
                              const arr = [...formData.tournaments];
                              arr[idx] = { ...arr[idx], structure: e.target.value };
                              updateField('tournaments', arr);
                            }}
                            className="cmd-input w-full h-10 px-4"
                          >
                            <option value="turbo">Turbo (10 Min Levels)</option>
                            <option value="standard">Standard (15-20 Min Levels)</option>
                            <option value="deep">Deep Stack (25-30 Min Levels)</option>
                            <option value="bounty">Bounty</option>
                            <option value="rebuy">Rebuy</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-sm font-medium text-white mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              min={today} value={t.scheduled_date}
                              onChange={(e) => {
                                const arr = [...formData.tournaments];
                                arr[idx] = { ...arr[idx], scheduled_date: e.target.value };
                                updateField('tournaments', arr);
                              }}
                              className="cmd-input w-full h-10 px-4"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-white mb-1">
                              Start Time
                            </label>
                            <input
                              type="time"
                              value={t.scheduled_time}
                              onChange={(e) => {
                                const arr = [...formData.tournaments];
                                arr[idx] = { ...arr[idx], scheduled_time: e.target.value };
                                updateField('tournaments', arr);
                              }}
                              className="cmd-input w-full h-10 px-4"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-white mb-1">
                            Max Entries{' '}
                            <span className="text-xs text-[#9FB3C8]">(Blank = Unlimited)</span>
                          </label>
                          <input
                            type="number"
                            min="2"
                            value={t.entries_cap}
                            onChange={(e) => {
                              const arr = [...formData.tournaments];
                              arr[idx] = { ...arr[idx], entries_cap: e.target.value };
                              updateField('tournaments', arr);
                            }}
                            placeholder="30"
                            className="cmd-input w-full h-10 px-4"
                          />
                        </div>

                        {/* Dan-fix/tournament-recurring (2026-05-12) */}
                        <div className="flex items-center justify-between p-3 bg-[#101D33] rounded-lg">
                          <div>
                            <p className="text-sm font-medium text-white">Recurring Tournament</p>
                            <p className="text-xs text-[#9FB3C8]">Set A Regular Schedule</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const arr = [...formData.tournaments];
                              arr[idx] = { ...arr[idx], recurring: !arr[idx].recurring };
                              updateField('tournaments', arr);
                            }}
                            aria-pressed={!!t.recurring}
                            className={`w-12 h-6 rounded-full transition-colors ${t.recurring ? 'bg-[#22D3EE]' : 'bg-[#445E77]'}`}
                          >
                            <div
                              className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${t.recurring ? 'translate-x-6' : 'translate-x-0.5'}`}
                            />
                          </button>
                        </div>

                        {t.recurring && (
                          <div>
                            <label className="block text-sm font-medium text-white mb-2">
                              Tournament Days (Select All That Apply)
                            </label>
                            <div className="flex flex-wrap gap-2">
                              {DAYS_OF_WEEK.map(({ value, label }) => {
                                const sel =
                                  Array.isArray(t.recurring_days) &&
                                  t.recurring_days.includes(value);
                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    onClick={() => {
                                      const arr = [...formData.tournaments];
                                      const cur = Array.isArray(arr[idx].recurring_days)
                                        ? arr[idx].recurring_days
                                        : [];
                                      arr[idx] = {
                                        ...arr[idx],
                                        recurring_days: sel
                                          ? cur.filter((d) => d !== value)
                                          : [...cur, value],
                                      };
                                      updateField('tournaments', arr);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                                      sel
                                        ? 'border-[#5AA9FF] bg-[#5AA9FF]/15 text-[#AADBFF] shadow-[0_0_8px_rgba(90, 169, 255,0.2)]'
                                        : 'border-[#445E77] text-[#9FB3C8] hover:bg-[#132240]'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                            {/* 2026-07-25 audit fix: recurring rows without a
                                first date never become real events - tell the
                                host the date above is required to schedule. */}
                            {!t.scheduled_date && (
                              <p className="text-xs text-[#22D3EE] mt-2">
                                Recurring Days Are Saved As Preferences Only. Choose A Date And Time To Publish One Occurrence. Additional Occurrences Must Be Scheduled From Manage.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        updateField('tournaments', [
                          ...(formData.tournaments || []),
                          {
                            name: '',
                            buy_in: '',
                            starting_stack: '',
                            structure: 'standard',
                            scheduled_date: '',
                            scheduled_time: formData.start_time || '19:00',
                            entries_cap: '',
                            recurring: false,
                            recurring_days: [],
                          },
                        ]);
                      }}
                      className="w-full h-10 rounded-lg border-2 border-dashed border-[#445E77] text-[#A9BDD1] hover:border-[#22D3EE] hover:text-[#22D3EE] flex items-center justify-center gap-2 transition"
                    >
                      <Plus className="w-4 h-4" /> Add Another Tournament
                    </button>
                  </div>
                )}
              </div>


              {scheduleProblem && <p id="schedule-warning" role="status" className="cmd-panel p-3 text-sm text-[#D9EEFF]">{scheduleProblem}</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(2)} className="cmd-btn cmd-btn-secondary flex-1 h-12 transition-colors">Back</button>
                <button type="button" disabled={!!scheduleProblem} aria-describedby={scheduleProblem ? 'schedule-warning' : undefined}
                  onClick={() => { setError(null); setStep(4); }} className="cmd-btn cmd-btn-primary flex-1 h-12 transition-colors disabled:opacity-50">Continue</button>
              </div>
            </div>
          )}
          {/* Step 4: Privacy */}
          {step === 4 && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 space-y-4">
                <h2 className="font-semibold text-white flex items-center gap-2"><Lock className="w-5 h-5 text-[#22D3EE]" />Privacy</h2>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Who Can Join?</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      ['private',true,'Completely Private','Unlisted. Review Every Request, Including Invitations.'],
                      ['private',false,'Invitation Only','A Private Invitation Can Grant Access. Share Links Still Need Approval.'],
                      ['public',true,'Public With Approval','Players Can Find Your Game And Request Access.'],
                      ['public',false,'Public And Open','Players Can Find And Join Your Game.'],
                    ].map(([visibility,approval,title,copy])=>{
                      const selected=formData.visibility===visibility && formData.requires_approval===approval;
                      const Icon=visibility==='private'?Lock:Globe;
                      return <button type="button" key={title} aria-pressed={selected}
                        onClick={()=>setFormData(old=>({...old,visibility,requires_approval:approval}))}
                        className={'rounded-lg p-3 text-left border '+(selected?'border-[#9ACCF4] bg-[#163661]':'border-[#445E77] bg-[#0D192E]')}>
                        <Icon className="mb-1 w-4 h-4"/>
                        <strong>{selected?'✓ ':''}{title}</strong>
                        <p className="mt-1 text-sm text-[#BDD0E2]">{copy}</p>
                      </button>;
                    })}
                  </div>
                  <p className="mt-2 text-sm text-[#BDD0E2]">A Shared Link May Reveal The Group Name And Images. Never Include Your Address.</p>
                  {formData.visibility==='public' && <div role="note" className="mt-3 rounded-lg border border-[#9ACCF4] bg-[#0D2440] p-3 text-sm">
                    <strong>Public Listings Need A Verified Phone</strong>
                    <p className="mt-1 text-[#BDD0E2]">Players See A Verified Host Badge On Your Game. Your Number Is Never Shown.</p>
                    <a className="cmd-btn cmd-btn-secondary mt-2 inline-flex" href={verifyPhoneHref('/hub/commander/home-games/create')}>Verify My Phone</a>
                    <a className="cmd-btn cmd-btn-secondary mt-2 ml-2 inline-flex" href="/hub/home-games/host-guide" target="_blank" rel="noreferrer">Read The Host Guide</a>
                  </div>}
                </fieldset>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(3)} className="cmd-btn cmd-btn-secondary flex-1 h-12">Back</button>
                <button type="button" onClick={() => setStep(5)} className="cmd-btn cmd-btn-primary flex-1 h-12">Continue</button>
              </div>
            </div>
          )}

          {/* Step 5: Invite */}
          {step === 5 && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 space-y-3">
                <h2 className="font-semibold text-white">Invite Players</h2>
                <p className="text-sm text-[#BDD0E2]">As Soon As Your Game Is Live You Can Send Invitations From The Next Screen And Any Time From Game Night Tools.</p>
                <ul className="text-sm text-[#BDD0E2] list-disc pl-5 space-y-1">
                  <li>Share Your Group Link Or Code. {formData.requires_approval ? 'You Approve Every Request.' : 'Players Join Without Approval.'}</li>
                  <li>Create A One-Time Invitation That Works Once And Expires.</li>
                  <li>Send A Smarter.Poker Friend A Single-Use Invitation In Messenger.</li>
                </ul>
                <p className="text-sm text-[#BDD0E2]">Invitations Never Include Your Address.</p>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(4)} className="cmd-btn cmd-btn-secondary flex-1 h-12">Back</button>
                <button type="button" onClick={() => setStep(6)} className="cmd-btn cmd-btn-primary flex-1 h-12">Continue</button>
              </div>
            </div>
          )}

          {/* Step 6: Ready. Exactly what players will see, the Host Terms, then Launch. */}
          {step === 6 && (
            <div className="space-y-6">
              {playerPreview}
              <section className="cmd-panel p-4 text-sm space-y-2 text-[#BDD0E2]" aria-label="Schedule Summary">
                <h3 className="font-semibold text-white">What Launch Publishes</h3>
                <p>{formData.visibility === 'public' ? 'Your Group Can Appear In Poker Near Me.' : 'Your Group Stays Off Public Maps.'}</p>
                <p>Room Time Zone · {roomZone}</p>
                {formData.first_date && <p>Review Your First Game After Launch · {formData.first_date} · {formData.start_time}</p>}
                {formData.schedules_tournaments && formData.tournaments.map((t,i) =>
                  <p className="break-words" key={i}>{t.name} · {t.scheduled_date ? 'Schedules At Launch · ' + t.scheduled_date + ' · ' + t.scheduled_time : 'Saved As A Plan'}</p>)}
                <button type="button" className="cmd-btn cmd-btn-secondary" disabled={submitting} onClick={() => setStep(3)}>Review Schedule</button>
              </section>
              <section className="cmd-panel p-6 space-y-3" aria-labelledby="host-terms-title">
                <h2 id="host-terms-title" className="font-semibold text-white">{HOST_TERMS_TITLE}</h2>
                {HOST_TERMS.map(term => <div key={term.heading}>
                  <h3 className="text-white font-semibold">{term.heading}</h3>
                  <p className="text-sm text-[#BDD0E2]">{term.text}</p>
                </div>)}
                <label className="flex items-start gap-3 min-h-11">
                  <input type="checkbox" checked={termsAgreed} onChange={e=>setTermsAgreed(e.target.checked)} className="mt-1 w-5 h-5"/>
                  <span>{HOST_TERMS_AGREEMENT}</span>
                </label>
              </section>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="cmd-btn cmd-btn-secondary flex-1 h-12 transition-colors"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting || uploadingLogo || !formData.profile_photo_url || !termsAgreed}
                  title={!formData.profile_photo_url ? 'Upload A Logo To Continue' : !termsAgreed ? 'Agree To The Host Terms To Launch' : ''}
                  className="cmd-btn cmd-btn-primary flex-1 h-12 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Launching...
                    </>
                  ) : !formData.profile_photo_url ? (
                    <>
                      <ImageIcon className="w-5 h-5" />
                      Upload Logo First
                    </>
                  ) : (
                    <>
                      <Check className="w-5 h-5" />
                      Launch
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
          {/* An unidentified acknowledgement is not a confirmed creation.
              Offer durable dashboard readback without resubmitting. */}
          {step === RESULT_STEP && !createdGroup && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 text-center">
                <div className="w-16 h-16 rounded-full bg-[#86DAFF]/20 flex items-center justify-center mx-auto mb-4">
                  <Check className="w-8 h-8 text-[#86DAFF]" />
                </div>
                <h2 className="text-xl font-bold text-white">Creation Not Confirmed</h2>
                <p className="text-[#9FB3C8] mt-1">
                  The Server Did Not Return A Group Record. Check Your Dashboard Before
                  Creating Another Group To Avoid A Duplicate.
                </p>
                <button
                  type="button"
                  onClick={() => router.push('/hub/commander/home-games')}
                  className="mt-4 cmd-btn cmd-btn-primary h-12 px-6"
                >
                  Go To My Home Games
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Group Created + Social Page + Schedule */}
          {step === RESULT_STEP && createdGroup && (
            <div className="space-y-6">
              <div className="cmd-panel p-6 text-center">
                <div className="w-16 h-16 rounded-full bg-[#86DAFF]/20 flex items-center justify-center mx-auto mb-4">
                  <Check className="w-8 h-8 text-[#86DAFF]" />
                </div>
                <h2 className="text-xl font-bold text-white">Group Created</h2>
                <div className="flex flex-wrap gap-2 my-3">
                  {createdSocialPage?.slug && !createdGroup.is_private && <a className="cmd-btn" href={'/hub/home-games/'+encodeURIComponent(createdSocialPage.slug)}>View Player Page</a>}
                  <a className="cmd-btn" href={'/hub/commander/home-games/'+createdGroup.id+'/manage?tab=events'}>Review Dates And Seats</a>
                  <a className="cmd-btn" href={'/hub/commander/home-games/'+createdGroup.id+'/manage?tab=members'}>Import Players</a>
                  <a className="cmd-btn" href={'/hub/commander/home-games/'+createdGroup.id+'/manage?tab=planner'}>Rules And Invitations</a>
                  <a className="cmd-btn" href={'/hub/commander/home-games/'+createdGroup.id+'/manage?tab=settings'}>Listing And Amenities</a>
                  <a className="cmd-btn cmd-btn-primary" href={'/hub/commander/home-games/'+createdGroup.id+'/manage?tab=night'}>Game Night Mode</a>
                </div>
                <p className="text-[#9FB3C8] mt-1">
                  {createdGroup.name} Is Created. {createdGroup.is_private ? 'Private Membership Is Required.' : 'Review Your Published Schedule Below.'}
                  {createdSocialPage ? ' Your Linked Social Page Is Ready.' : ' Linked Social Page Confirmation Is Unavailable. Check Manage Before Sharing.'}
                </p>
              </div>

              <HomeSetupInvite group={createdGroup}/>
              {tournamentPublication && (
                <div className="cmd-panel p-5 space-y-3" role="status" aria-live="polite">
                  <h3 className="font-semibold text-white">Tournament Publication</h3>
                  <p className="text-sm text-[#A9BDD1]">{tournamentPublication.confirmed.length} Occurrences Confirmed.</p>
                  {tournamentPublication.unconfirmed.length > 0 && (
                    <p className="text-sm text-[#22D3EE]">
                      {tournamentPublication.unconfirmed.length} Occurrences Are Not Confirmed: {tournamentPublication.unconfirmed.map((plan) => plan.name).join(', ')}.
                      Check Your Saved Schedule Before Adding Them Again. A Connection Failure May Have Occurred After Saving.
                    </p>
                  )}
                  {tournamentPublication.unscheduled.length > 0 && (
                    <p className="text-sm text-[#22D3EE]">
                      {tournamentPublication.unscheduled.length} Named Plans Have No Complete Date And Time And Were Not Published.
                    </p>
                  )}
                  <button type="button" onClick={() => router.push(`/hub/commander/home-games/${createdGroup.id}/manage`)} className="cmd-btn cmd-btn-secondary w-full h-12">
                    Review Saved Schedule
                  </button>
                </div>
              )}

              {/* Social Page Progress Bar */}
              {createdSocialPage &&
                (() => {
                  const sp = createdSocialPage;
                  const checks = [
                    {
                      label: 'Name & Description',
                      icon: FileText,
                      done: !!(sp.name && sp.description),
                    },
                    { label: 'Profile Photo', icon: ImageIcon, done: !!sp.avatar_url },
                    {
                      label: 'Cover Photo',
                      icon: ImageIcon,
                      done: !!(sp.cover_url || sp.metadata?.cover_photo_url),
                    },
                    { label: 'Location', icon: MapPin, done: !!sp.location_city },
                    ...(tournamentPublication ? [{ label: 'First Tournament Confirmed', icon: Clock, done: !!tournamentPublication.confirmed.length }] : []),
                  ];
                  const completed = checks.filter((c) => c.done).length;
                  const pct = Math.round((completed / checks.length) * 100);
                  return (
                    <div className="cmd-panel p-5 space-y-4">
                      <div className="flex items-center gap-3">
                        <Share2 className="w-5 h-5 text-[#5AA9FF]" />
                        <div className="flex-1">
                          <h3 className="font-semibold text-white text-sm">
                            Social Page: {sp.name}
                          </h3>
                          <p className="text-xs text-[#9FB3C8] mt-0.5">
                            Complete Your Page So Players Can Follow And Find Your Game
                          </p>
                        </div>
                        <span className="text-xs font-bold text-[#AADBFF]">{pct}%</span>
                      </div>
                      {/* Progress bar */}
                      <div className="h-2 bg-[#1E293B] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${pct}%`,
                            background:
                              pct === 100
                                ? 'linear-gradient(90deg, #86DAFF, #22D3EE)'
                                : 'linear-gradient(90deg, #5AA9FF, #AADBFF)',
                          }}
                        />
                      </div>
                      {/* Checklist */}
                      <div className="space-y-2">
                        {checks.map((item, idx) => (
                          <div
                            key={idx}
                            className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                              item.done
                                ? 'bg-[#86DAFF]/10'
                                : 'bg-[#0D192E] hover:bg-[#132240] cursor-pointer'
                            }`}
                            onClick={() => {
                              // Dan-fix/manage-redirect (2026-05-12): home-game social
                              // pages are quarantined from /api/social/pages (Phase 15).
                              // Send users to the home-group native manage page instead.
                              if (!item.done && createdGroup?.id) {
                                router.push(`/hub/commander/home-games/${createdGroup.id}/manage`);
                              }
                            }}
                          >
                            {item.done ? (
                              <Check className="w-4 h-4 text-[#86DAFF]" />
                            ) : (
                              <item.icon className="w-4 h-4 text-[#9FB3C8]" />
                            )}
                            <span
                              className={`text-sm ${item.done ? 'text-[#86DAFF] line-through' : 'text-white'}`}
                            >
                              {item.label}
                            </span>
                            {!item.done && (
                              <ChevronRight className="w-3 h-3 text-[#9FB3C8] ml-auto" />
                            )}
                          </div>
                        ))}
                      </div>
                      {/* Dan-fix/manage-redirect (2026-05-12): redirect to the
                        home-group native manage page, not the quarantined
                        social-pages route which returns 404 for home_game pages. */}
                      <button
                        onClick={() =>
                          router.push(`/hub/commander/home-games/${createdGroup.id}/manage`)
                        }
                        className="cmd-btn cmd-btn-secondary w-full h-10 text-sm flex items-center justify-center gap-2"
                      >
                        <Share2 className="w-4 h-4" />
                        Complete Your Home Group Setup
                      </button>
                    </div>
                  );
                })()}

              {/* Dan-fix/first-game-collapse (2026-05-12): toggle disclosure.
                  Closed by default. When opened, the form is fully prefilled
                  from the group data the user already entered. */}
              <button
                type="button"
                onClick={() => setShowFirstGameForm((v) => !v)}
                className="cmd-btn cmd-btn-secondary w-full h-10 text-sm flex items-center justify-center gap-2"
              >
                <Calendar className="w-4 h-4" />
                {showFirstGameForm
                  ? 'Hide First Game Schedule'
                  : 'Schedule Your First Game (Optional)'}
              </button>

              {firstGameError && (
                <div
                  className="mb-3 p-3 bg-[#EF4444]/10 border border-[#EF4444]/40 rounded-lg"
                  role="alert"
                >
                  <p className="text-sm font-semibold text-[#EF4444]">
                    {firstGameNeedsReview ? 'Schedule Confirmation Required' : 'Could Not Schedule The First Game'}
                  </p>
                  <p className="text-sm text-[#FCA5A5] mt-1">{firstGameError}</p>
                  {firstGameNeedsReview && (
                    <button type="button" onClick={() => router.push(`/hub/commander/home-games/${createdGroup.id}`)} className="cmd-btn cmd-btn-secondary w-full h-12 mt-3">
                      Review Saved Group Schedule
                    </button>
                  )}
                </div>
              )}
              {showFirstGameForm && !firstGameNeedsReview && (
                <CreateGameForm
                  groupId={createdGroup.id}
                  timezone={createdGroup.timezone || roomZone}
                  isLoading={eventSubmitting}
                  initialData={{
                    event_date:formData.first_date || '',
                    // Title: seed with group name so user just appends a label like "Night 1"
                    title: createdGroup?.name || formData.name || '',
                    // Game type: pass-through. 'tournament' isn't in CreateGameForm's
                    // GAME_TYPES list, so map it to empty so the user picks a valid one.
                    game_type:
                      previewTable?.game_type === 'tournament' ? '' : previewTable?.game_type || 'nlhe',
                    // Stakes: resolve Custom to the typed-in value
                    stakes:
                      previewTable?.stakes === 'Custom'
                        ? previewTable.custom_stakes || ''
                        : previewTable?.stakes || '',
                    // Buy-ins: pass numbers as strings (text input expects strings)
                    buy_in_min:
                      formData.min_buyin !== '' && formData.min_buyin != null
                        ? String(formData.min_buyin)
                        : '',
                    buy_in_max:
                      formData.max_buyin !== '' && formData.max_buyin != null
                        ? String(formData.max_buyin)
                        : '',
                    max_players: formData.max_players || 9,
                    // Start/end time: prefill from group's typical schedule
                    start_time: formData.start_time || '',
                    end_time: formData.end_time || '',
                  }}
                  onSubmit={async (eventData) => {
                    if (eventSubmissionLockRef.current || firstGameNeedsReview) return;
                    const issue = locationProblem(eventData.title, eventData.description, eventData.stakes, eventData.notes)
                      || startProblem(eventData.event_date, eventData.start_time, createdGroup.timezone || roomZone);
                    if (issue) return setFirstGameError(issue);
                    if (tournamentPublication?.confirmed?.some(plan => plan.date === eventData.event_date)) {
                      return setFirstGameError('That Date Already Has A Tournament. Choose Another Date.');
                    }
                    eventSubmissionLockRef.current = true;
                    // Audit-fix/event-field-mapping (2026-05-12): the shared
                    // CreateGameForm component uses field names that DO NOT match
                    // /api/home-games/events. Without this remap, every submit
                    // returns 400 (missing scheduled_date) and the form silently
                    // does nothing. Map names here at the integration boundary so
                    // the shared component stays generic.
                    setEventSubmitting(true);
                    setFirstGameError(null);
                    try {
                      const token = getAccessToken();
                      if (!token) {
                        setFirstGameError('Please Sign In Again - Your Session Expired.');
                        return;
                      }
                      const apiPayload = {
                        group_id: eventData.group_id,
                        title: eventData.title,
                        description: eventData.description,
                        game_type: eventData.game_type,
                        stakes: eventData.stakes,
                        // API expects buyin_min/buyin_max, NOT buy_in_min/buy_in_max.
                        buyin_min: eventData.buy_in_min,
                        buyin_max: eventData.buy_in_max,
                        // API expects scheduled_date, NOT event_date.
                        scheduled_date: eventData.event_date,
                        start_time: eventData.start_time,
                        end_time: eventData.end_time || undefined,
                        max_players: eventData.max_players,
                        allow_guests: !!eventData.allow_guests,
                        // API expects special_rules, NOT notes.
                        special_rules: eventData.notes || undefined,
                      };
                      const result = await submitHomeGameOccurrence(fetch, apiPayload, token, eventSubmissionTokenRef.current);
                      if (result.status === 'confirmed' || result.status === 'rejected') {
                        eventSubmissionTokenRef.current = makeToken();
                      }
                      if (result.status === 'confirmed') {
                        if (result.host_seat_confirmed === false) toast.warning('Game Saved. Check Your Host Seat On The Roster.', 8000);
                        router.push(`/hub/commander/home-games/${createdGroup.id}`);
                      } else {
                        setFirstGameError(result.message);
                        setFirstGameNeedsReview(result.status === 'unknown');
                      }
                    } catch (err) {
                      console.warn('Schedule event error:', err);
                      setFirstGameError(
                        err && err.message
                          ? err.message
                          : 'Failed To Schedule. Check Your Details And Try Again.'
                      );
                    } finally {
                      eventSubmissionLockRef.current = false;
                      setEventSubmitting(false);
                    }
                  }}
                  onCancel={() => router.push(`/hub/commander/home-games/${createdGroup.id}`)}
                />
              )}

              <button
                onClick={() => router.push(`/hub/commander/home-games/${createdGroup.id}`)}
                className="w-full text-center text-sm text-[#9FB3C8] hover:text-white transition-colors py-2 flex items-center justify-center gap-2"
              >
                Skip - Go To Group
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

CreateHomeGamePage.getLayout = commanderPageLayout;
