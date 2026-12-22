"""The one Python writer of operational alerts, for standalone scrapers.

Operational faults are recorded in public.operational_alert_events, and the
production-alerts fleet triages that store by payload.target_task_id. A row
without it reaches the store but never the lane that must fix it, so every
payload this module sends is addressed to the fleet at the moment it is sent.

The rule is the one src/lib/operationalAlerts.mjs applies in this repository:
a payload that names no destination (absent, null or blank) is addressed to the
fleet, one that names the fleet is kept, and one that names anything else is
refused, as smarter-poker-workers src/lib/operationalAlerts.ts refuses it. It is
never re-addressed, because a caller asking for another destination has a
defect it must see, and never recorded as it is, because the fleet would not
see the row.

scripts/local_scraper_runtime.py cannot import this module: its runner is copied
alone outside the release it supervises. It carries a mirror of FLEET_TASK_ID
and addressed(), and scripts/test_operational_alerts.py fails CI if the mirror
differs from this module.
"""
import hashlib
import json
import urllib.parse
import urllib.request


# The production-alerts fleet task: the destination of every operational alert.
FLEET_TASK_ID = '01a09b86-5ba8-7290-8657-1041f13dd3ca'
RECORDER = '/rest/v1/rpc/fn_record_operational_alert'


class ForeignDestination(ValueError):
    """The payload names a destination other than the production-alerts fleet."""


def addressed(payload):
    """Return a copy of payload whose target_task_id is the fleet's.

    Absent, null or blank names no destination and is filled. The fleet's id
    is kept. Any other value is refused with ForeignDestination.
    """
    if not isinstance(payload, dict):
        raise TypeError('an operational alert payload is a JSON object')
    requested = payload.get('target_task_id')
    if requested is None or (isinstance(requested, str) and not requested.strip()):
        return dict(payload, target_task_id=FLEET_TASK_ID)
    if requested == FLEET_TASK_ID:
        return dict(payload)
    raise ForeignDestination('payload.target_task_id names a task other than the production-alerts fleet')


def deliver(supabase_url, service_key, event, opener=None):
    """Record one event through fn_record_operational_alert and return its receipt.

    This is the module's only network path and it addresses the payload itself,
    so no caller can record a row the fleet cannot see.
    """
    if not service_key or not supabase_url:
        raise RuntimeError('Operational inbox credentials are missing')
    body = dict(event, p_payload=addressed(event.get('p_payload')))
    request = urllib.request.Request(
        supabase_url.rstrip('/') + RECORDER,
        data=json.dumps(body).encode(), method='POST',
        headers={'apikey': service_key, 'Authorization': 'Bearer ' + service_key,
                 'Content-Type': 'application/json'})
    with (opener or urllib.request.urlopen)(request, timeout=15) as response:
        receipt = json.load(response)
    if isinstance(receipt, bool) or not isinstance(receipt, int) or receipt <= 0:
        raise RuntimeError('Operational inbox did not return a receipt')
    return receipt


def record_alert(source, message, batch_id, supabase_url, service_key):
    evidence = {'message': message, 'batch_id': batch_id}
    # The destination is stored beside the evidence and never enters the key,
    # so one failure keeps one identity however it is routed.
    event_key = hashlib.sha256(json.dumps(evidence, sort_keys=True).encode()).hexdigest()
    return deliver(supabase_url, service_key, {
        'p_source': source, 'p_event_key': event_key,
        'p_alertname': 'ScraperFailure', 'p_status': 'firing',
        'p_severity': 'critical', 'p_payload': evidence})


def record_local_runtime_alert(
    source, event_key, alertname, severity, payload,
    supabase_url, service_key, opener=None,
):
    """Record a firing local-runtime operational alert addressed to the fleet."""
    if not isinstance(source, str) or not source.strip():
        raise ValueError('source is required')
    if not isinstance(event_key, str) or not event_key.strip():
        raise ValueError('event_key is required')
    return deliver(supabase_url, service_key, {
        'p_source': source,
        'p_event_key': event_key,
        'p_alertname': alertname,
        'p_status': 'firing',
        'p_severity': severity,
        'p_payload': dict(payload or {}),
    }, opener=opener)


def resolve_local_runtime_alert(
    source, event_key, alertname, resolved_at, payload,
    supabase_url, service_key, opener=None,
):
    """Emit the matching :resolved twin verified by fn_sp_original_alert_proof."""
    if not isinstance(source, str) or not source.strip():
        raise ValueError('source is required')
    if not isinstance(event_key, str) or not event_key.strip():
        raise ValueError('event_key is required')
    base_key = event_key[:-9] if event_key.endswith(':resolved') else event_key
    body = dict(payload or {})
    body['resolves'] = base_key
    body['resolved_at'] = resolved_at
    return deliver(supabase_url, service_key, {
        'p_source': source,
        'p_event_key': base_key + ':resolved',
        'p_alertname': alertname,
        'p_status': 'resolved',
        'p_severity': 'info',
        'p_payload': body,
    }, opener=opener)


def resolve_scraper_alerts(
    source, batch_id, summary, supabase_url, service_key, opener=None,
):
    """Resolve open firing ScraperFailure alerts for source after a clean run."""
    if not isinstance(source, str) or not source.strip():
        raise ValueError('source is required')
    if not service_key or not supabase_url:
        return None
    query = urllib.parse.urlencode({
        'select': 'id,event_key',
        'source': 'eq.' + source.strip(),
        'alertname': 'eq.ScraperFailure',
        'status': 'eq.firing',
        'investigation_status': 'in.(new,investigating)',
        'limit': '50',
    })
    lookup = urllib.request.Request(
        supabase_url.rstrip('/') + '/rest/v1/operational_alert_events?' + query,
        method='GET',
        headers={'apikey': service_key, 'Authorization': 'Bearer ' + service_key},
    )
    with (opener or urllib.request.urlopen)(lookup, timeout=15) as response:
        rows = json.load(response)
    if not isinstance(rows, list) or not rows:
        return None
    open_ids = [
        int(row['id']) for row in rows
        if isinstance(row, dict) and isinstance(row.get('id'), int) and not isinstance(row.get('id'), bool) and row['id'] > 0
    ]
    if not open_ids:
        return None
    first_key = str((rows[0] or {}).get('event_key') or (source.strip() + ':scraper_failure'))
    base_key = first_key[:-9] if first_key.endswith(':resolved') else first_key
    return deliver(supabase_url, service_key, {
        'p_source': source.strip(),
        'p_event_key': base_key + ':resolved',
        'p_alertname': 'ScraperFailure',
        'p_status': 'resolved',
        'p_severity': 'info',
        'p_payload': {
            'resolves': base_key,
            'resolves_event_ids': open_ids,
            'batch_id': batch_id,
            'message': summary,
        },
    }, opener=opener)
