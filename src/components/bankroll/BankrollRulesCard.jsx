import BankrollHeaderAdd from './BankrollHeaderAdd';
/**
 * BANKROLL RULES CARD
 * Displays pre-made + custom bankroll rules that users can toggle on/off
 * Includes "Add Custom Rule" functionality
 */

import { GRADIENTS, METAL } from './metalStyles';
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import toast from '../../stores/toastStore';
import { BANKROLL_RULE_UPSERT } from '../../lib/bankroll/naturalKeys.mjs';
import { formatCurrency } from '../../lib/bankroll/currencyUtils';

const PREMADE_RULES = [
  {
    rule_type: 'stop_loss_session',
    label: 'Session Stop-Loss',
    description: 'Alert When Session Loss Exceeds This Amount',
    defaultValue: 500,
    format: (v, displayEUR) => formatCurrency(v, displayEUR),
    unit: '$',
  },
  {
    rule_type: 'stop_loss_day',
    label: 'Daily Stop-Loss',
    description: 'Alert When Total Daily Loss Exceeds This Amount',
    defaultValue: 1000,
    format: (v, displayEUR) => formatCurrency(v, displayEUR),
    unit: '$',
  },
  {
    rule_type: 'max_buyin_percent',
    label: 'Max Buy-In %',
    description: 'Alert When a Single Buy-in Exceeds This % of Bankroll',
    defaultValue: 5,
    format: (v) => `${v}%`,
    unit: '%',
  },
  {
    rule_type: 'win_goal_session',
    label: 'Session Win Goal',
    description: 'Notify When Session Profit Reaches This Amount',
    defaultValue: 1000,
    format: (v, displayEUR) => formatCurrency(v, displayEUR),
    unit: '$',
  },
  {
    rule_type: 'stop_loss_month',
    label: 'Monthly Stop-Loss',
    description: 'Alert When Monthly Loss Exceeds This Amount',
    defaultValue: 5000,
    format: (v, displayEUR) => formatCurrency(v, displayEUR),
    unit: '$',
  },
  {
    rule_type: 'time_limit_session',
    label: 'Session Time Limit',
    description: 'Alert When Session Exceeds This Many Hours',
    defaultValue: 8,
    format: (v) => `${v} hrs`,
    unit: 'hrs',
  },
];

export default function BankrollRulesCard({ userId, displayEUR = false }) {
  const [rules, setRules] = useState({}); // { rule_type: { id, value, is_active, label, description, unit } }
  const [customRules, setCustomRules] = useState([]); // custom rules from DB
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [editValue, setEditValue] = useState('');

  // "Add Custom Rule" form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newUnit, setNewUnit] = useState('$');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadRules();
  }, [userId]);

  const loadRules = async () => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('bankroll_rules')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      const ruleMap = {};
      const customs = [];
      (data || []).forEach(r => {
        if (r.rule_type?.startsWith('custom_')) {
          customs.push(r);
        } else {
          ruleMap[r.rule_type] = r;
        }
      });
      setRules(ruleMap);
      setCustomRules(customs);
      setLoadFailed(false);
    } catch (err) {
      // A failed read used to draw every rule switched off, which is not what
      // the player has set. Say it failed and offer a retry instead.
      console.warn('[BankrollRules] Load error:', err?.message || err);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = async (premadeRule) => {
    if (!userId || isSaving) return;
    const existing = rules[premadeRule.rule_type];
    setIsSaving(true);
    try {
      if (existing) {
        const newActive = !existing.is_active;
        const { data: updated, error } = await supabase
          .from('bankroll_rules')
          .update({ is_active: newActive, updated_at: new Date().toISOString() })
          .eq('id', existing.id)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();
        if (error || !updated) throw error || new Error('Rule Not Found');
        setRules(prev => ({
          ...prev,
          [premadeRule.rule_type]: { ...existing, is_active: newActive },
        }));
        toast.success(newActive ? `${premadeRule.label} Enabled` : `${premadeRule.label} Disabled`);
      } else {
        const { data, error } = await supabase
          .from('bankroll_rules')
          // The page also creates the default rules on open; a plain insert
          // racing that (or a stale list) hit the (user_id, rule_type) key.
          .upsert({
            user_id: userId,
            rule_type: premadeRule.rule_type,
            value: premadeRule.defaultValue,
            is_active: true,
            is_strict: false,
          }, BANKROLL_RULE_UPSERT)
          .select()
          .maybeSingle();
        if (error || !data) throw error || new Error('Failed To Save Rule');
        setRules(prev => ({ ...prev, [premadeRule.rule_type]: data }));
        toast.success(`${premadeRule.label} Enabled`);
      }
    } catch (err) {
      console.warn('[BankrollRules] Toggle error:', err);
      toast.error('Failed To Update Rule');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleCustom = async (customRule) => {
    if (!userId || isSaving) return;
    setIsSaving(true);
    try {
      const newActive = !customRule.is_active;
      const { data: updated, error } = await supabase
        .from('bankroll_rules')
        .update({ is_active: newActive, updated_at: new Date().toISOString() })
        .eq('id', customRule.id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
      if (error || !updated) throw error || new Error('Rule Not Found');
      setCustomRules(prev => prev.map(r =>
        r.id === customRule.id ? { ...r, is_active: newActive } : r
      ));
      toast.success(newActive ? 'Rule Enabled' : 'Rule Disabled');
    } catch (err) {
      toast.error('Failed To Update Rule');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveValue = async (premadeRule) => {
    if (!userId || isSaving) return;
    const existing = rules[premadeRule.rule_type];
    const newValue = parseFloat(editValue);
    if (isNaN(newValue) || newValue <= 0) {
      toast.error('Enter A Valid Number');
      return;
    }
    setIsSaving(true);
    try {
      if (existing) {
        const { data: updated, error } = await supabase
          .from('bankroll_rules')
          .update({ value: newValue, updated_at: new Date().toISOString() })
          .eq('id', existing.id)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();
        if (error || !updated) throw error || new Error('Rule Not Found');
        setRules(prev => ({
          ...prev,
          [premadeRule.rule_type]: { ...existing, value: newValue },
        }));
      } else {
        const { data, error } = await supabase
          .from('bankroll_rules')
          // The page also creates the default rules on open; a plain insert
          // racing that (or a stale list) hit the (user_id, rule_type) key.
          .upsert({
            user_id: userId,
            rule_type: premadeRule.rule_type,
            value: newValue,
            is_active: true,
            is_strict: false,
          }, BANKROLL_RULE_UPSERT)
          .select()
          .maybeSingle();
        if (error || !data) throw error || new Error('Failed To Save Rule');
        setRules(prev => ({ ...prev, [premadeRule.rule_type]: data }));
      }
      toast.success('Value Updated');
      setEditingRule(null);
      setEditValue('');
    } catch (err) {
      toast.error('Failed To Save');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCustomValue = async (customRule) => {
    if (!userId || isSaving) return;
    const val = parseFloat(editValue);
    if (isNaN(val) || val <= 0) {
      toast.error('Enter A Valid Number');
      return;
    }
    setIsSaving(true);
    try {
      const { data: updated, error } = await supabase
        .from('bankroll_rules')
        .update({ value: val, updated_at: new Date().toISOString() })
        .eq('id', customRule.id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
      if (error || !updated) throw error || new Error('Rule Not Found');
      setCustomRules(prev => prev.map(r =>
        r.id === customRule.id ? { ...r, value: val } : r
      ));
      toast.success('Value Updated');
      setEditingRule(null);
      setEditValue('');
    } catch (err) {
      toast.error('Failed To Save');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCustomRule = async () => {
    if (!userId || isSaving) return;
    if (!newLabel.trim()) {
      toast.error('Rule Name Is Required');
      return;
    }
    const val = parseFloat(newValue);
    if (isNaN(val) || val <= 0) {
      toast.error('Enter A Valid Threshold Value');
      return;
    }
    setIsSaving(true);
    try {
      const ruleType = `custom_${Date.now()}`;
      const { data, error } = await supabase
        .from('bankroll_rules')
        .insert({
          user_id: userId,
          rule_type: ruleType,
          value: val,
          is_active: true,
          is_strict: false,
          label: newLabel.trim(),
          description: newDescription.trim() || null,
          unit: newUnit,
        })
        .select()
        .maybeSingle();
      if (error || !data) throw error || new Error('Failed To Create Rule');
      setCustomRules(prev => [...prev, data]);
      setNewLabel('');
      setNewDescription('');
      setNewValue('');
      setNewUnit('$');
      setShowAddForm(false);
      toast.success('Custom Rule Created!');
    } catch (err) {
      console.warn('[BankrollRules] Add custom error:', err);
      toast.error('Failed To Create Rule');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustom = async (customRule) => {
    if (!userId || isSaving) return;
    setIsSaving(true);
    try {
      const { data: deleted, error } = await supabase
        .from('bankroll_rules')
        .delete()
        .eq('id', customRule.id)
        .eq('user_id', userId)
        .select('id')
        .maybeSingle();
      if (error || !deleted) throw error || new Error('Rule Not Found');
      setCustomRules(prev => prev.filter(r => r.id !== customRule.id));
      toast.success('Rule Deleted');
    } catch (err) {
      toast.error('Failed To Delete Rule');
    } finally {
      setIsSaving(false);
    }
  };

  const formatCustomValue = (rule) => {
    const u = rule.unit || '$';
    if (u === '%') return `${rule.value}%`;
    if (u === 'hrs') return `${rule.value} hrs`;
    return formatCurrency(Number(rule.value), displayEUR);
  };

  if (!isLoading && loadFailed) {
    return (
      <div className="sd-panel" style={styles.container}>
        <h3 style={styles.title}>Bankroll Rules</h3>
        <div role="alert" style={{ padding: 20, textAlign: 'center', color: '#b6c9dd', fontSize: 14, display: 'grid', gap: 12, justifyItems: 'center' }}>
          Could Not Load Your Rules. Check Your Connection.
          <button type="button" style={styles.addRuleBtn} onClick={loadRules}>Try Again</button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="sd-panel" style={styles.container}>
        <h3 style={styles.title}>Bankroll Rules</h3>
        <div style={{ padding: 20, textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>
          Loading Rules...
        </div>
      </div>
    );
  }

  return (
    <div className="sd-panel" style={styles.container}>
      <h3 style={styles.title}>Bankroll Rules</h3>
      <p style={styles.subtitle}>Toggle Rules On Or Off. Tap The Value To Customize.</p>
      <div style={styles.ruleList}>
        {PREMADE_RULES.map((premade) => {
          const existing = rules[premade.rule_type];
          const isActive = existing?.is_active || false;
          const currentValue = existing?.value || premade.defaultValue;
          const isEditing = editingRule === premade.rule_type;

          return (
            <div key={premade.rule_type} style={{
              ...styles.ruleItem,
              opacity: isActive ? 1 : 0.5,
            }}>
              <div style={styles.ruleTop}>
                <div style={styles.ruleInfo}>
                  <span style={styles.ruleLabel}>{premade.label}</span>
                  <span style={styles.ruleDesc}>{premade.description}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label={premade.label}
                  onClick={() => handleToggle(premade)}
                  style={{
                    ...styles.toggle,
                    background: isActive ? '#2374e1' : 'rgba(255,255,255,0.1)',
                  }}
                >
                  <div style={{
                    ...styles.toggleKnob,
                    transform: isActive ? 'translateX(16px)' : 'translateX(0)',
                  }} />
                </button>
              </div>
              {isActive && (
                <div style={styles.ruleValueRow}>
                  {isEditing ? (
                    <div style={styles.editRow}>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        aria-label={premade.label + ' Value'}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSaveValue(premade); }}
                        style={styles.editInput}
                        autoFocus
                        placeholder={String(currentValue)}
                      />
                      <span style={styles.editUnit}>{premade.unit}</span>
                      <button type="button" style={styles.saveBtn} onClick={() => handleSaveValue(premade)}>Save</button>
                      <button type="button" aria-label="Cancel" style={styles.cancelBtn} onClick={() => { setEditingRule(null); setEditValue(''); }}>✕</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={'Change ' + premade.label + ', Now ' + premade.format(currentValue, displayEUR)}
                      style={styles.valueBtn}
                      onClick={() => { setEditingRule(premade.rule_type); setEditValue(String(currentValue)); }}
                    >
                      {premade.format(currentValue, displayEUR)} ✎
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Custom Rules */}
        {customRules.length > 0 && (
          <>
            <div style={{ margin: '12px 0 4px', borderTop: '1px solid #41617b', paddingTop: 12 }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#b6c9dd', textTransform: 'uppercase', letterSpacing: 0.5 }}>Custom Rules</span>
            </div>
            {customRules.map((cr) => {
              const isEditing = editingRule === cr.id;
              return (
                <div key={cr.id} style={{
                  ...styles.ruleItem,
                  opacity: cr.is_active ? 1 : 0.5,
                }}>
                  <div style={styles.ruleTop}>
                    <div style={styles.ruleInfo}>
                      <span style={styles.ruleLabel}>{cr.label || cr.rule_type}</span>
                      {cr.description && <span style={styles.ruleDesc}>{cr.description}</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustom(cr)}
                        style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: 14, cursor: 'pointer', padding: '2px 4px', minHeight: 44 }}
                        aria-label={'Delete ' + (cr.label || 'Custom Rule')}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!!cr.is_active}
                        aria-label={cr.label || 'Custom Rule'}
                        onClick={() => handleToggleCustom(cr)}
                        style={{
                          ...styles.toggle,
                          background: cr.is_active ? '#2374e1' : 'rgba(255,255,255,0.1)',
                        }}
                      >
                        <div style={{
                          ...styles.toggleKnob,
                          transform: cr.is_active ? 'translateX(16px)' : 'translateX(0)',
                        }} />
                      </button>
                    </div>
                  </div>
                  {cr.is_active && (
                    <div style={styles.ruleValueRow}>
                      {isEditing ? (
                        <div style={styles.editRow}>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            aria-label={(cr.label || 'Custom Rule') + ' Value'}
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            style={styles.editInput}
                            autoFocus
                            placeholder={String(cr.value)}
                          />
                          <span style={styles.editUnit}>{cr.unit || '$'}</span>
                          <button type="button" style={styles.saveBtn} onClick={() => handleSaveCustomValue(cr)}>Save</button>
                          <button type="button" aria-label="Cancel" style={styles.cancelBtn} onClick={() => { setEditingRule(null); setEditValue(''); }}>✕</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={'Change ' + (cr.label || 'Custom Rule') + ', Now ' + formatCustomValue(cr)}
                          style={styles.valueBtn}
                          onClick={() => { setEditingRule(cr.id); setEditValue(String(cr.value)); }}
                        >
                          {formatCustomValue(cr)} ✎
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* Add Custom Rule Button / Form */}
      {!showAddForm ? (
        <BankrollHeaderAdd label="Add Custom Rule" onClick={() => setShowAddForm(true)}>
            <button
              onClick={() => setShowAddForm(true)}
              style={styles.addRuleBtn}
            >
              + Add Custom Rule
            </button>
        </BankrollHeaderAdd>
      ) : (
        <div style={styles.addForm}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#edf6ff' }}>New Custom Rule</span>
            <button
              type="button"
              aria-label="Close New Custom Rule"
              onClick={() => { setShowAddForm(false); setNewLabel(''); setNewDescription(''); setNewValue(''); setNewUnit('$'); }}
              style={{ background: 'none', border: 'none', color: '#b6c9dd', fontSize: 16, cursor: 'pointer' }}
            >✕</button>
          </div>
          <input
            type="text"
            aria-label="Rule Name"
            maxLength={60}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Rule Name (e.g. Weekly Loss Limit)"
            style={styles.formInput}
          />
          <input
            type="text"
            aria-label="Rule Description"
            maxLength={160}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Description (optional)"
            style={{ ...styles.formInput, marginTop: 8 }}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              aria-label="Threshold Value"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder="Threshold Value"
              style={{ ...styles.formInput, flex: 1 }}
            />
            <select
              aria-label="Threshold Unit"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              style={styles.formSelect}
            >
              <option value="$">$</option>
              <option value="%">%</option>
              <option value="hrs">Hours</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleAddCustomRule}
            disabled={isSaving}
            style={{
              ...styles.saveBtn,
              width: '100%',
              marginTop: 12,
              padding: '10px 16px',
              fontSize: 14,
              opacity: isSaving ? 0.6 : 1,
            }}
          >
            {isSaving ? 'Saving...' : 'Create Rule'}
          </button>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    marginBottom: 24,
  },
  title: {
    fontSize: 14,
    fontWeight: 600,
    color: '#edf6ff',
    margin: '0 0 4px',
  },
  subtitle: {
    fontSize: 14,
    color: '#b6c9dd',
    margin: '0 0 14px',
  },
  ruleList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  ruleItem: {
    padding: 12,
    background: '#22394e',
    borderRadius: 8,
    border: '2px solid #41617b',
    transition: 'opacity 0.2s',
  },
  ruleTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ruleInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    flex: 1,
    marginRight: 12,
  },
  ruleLabel: {
    fontSize: 14,
    fontWeight: 600,
    color: '#edf6ff',
  },
  ruleDesc: {
    fontSize: 14,
    color: '#b6c9dd',
  },
  toggle: {
    width: 40,
    height: 24,
    borderRadius: 12,
    border: 'none',
    padding: 3,
    cursor: 'pointer',
    position: 'relative',
    flexShrink: 0,
    transition: 'background 0.2s',
  },
  toggleKnob: {
    width: 18,
    height: 18,
    borderRadius: '50%',
    background: '#fff',
    transition: 'transform 0.2s',
  },
  ruleValueRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTop: '1px solid #41617b',
  },
  valueBtn: {
    background: 'none',
    border: 'none',
    color: '#92cfff',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    padding: 0,
  },
  editRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  editInput: {
    width: 80,
    padding: '4px 8px',
    background: '#081320',
    border: '2px solid #41617b',
    borderRadius: 4,
    color: '#edf6ff',
    fontSize: 14,
  },
  editUnit: {
    fontSize: 14,
    color: '#b6c9dd',
  },
  saveBtn: {
    padding: '4px 10px',
    background: GRADIENTS.cyanAction,
    border: `1px solid ${METAL.highlight}`,
    borderRadius: 4,
    color: '#edf6ff',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
  },
  cancelBtn: {
    background: 'none',
    border: 'none',
    color: '#b6c9dd',
    fontSize: 14,
    cursor: 'pointer',
    padding: '2px 4px',
  },
  addRuleBtn: {
    width: '100%',
    marginTop: 12,
    padding: '12px 16px',
    background: 'transparent',
    border: '1px dashed #41617b',
    borderRadius: 8,
    color: '#92cfff',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background 0.15s, border-color 0.15s',
  },
  addForm: {
    marginTop: 12,
    padding: 14,
    background: '#22394e',
    border: '2px solid rgba(255,255,255,0.15)',
    borderRadius: 8,
    outline: '3px solid rgba(255,255,255,0.3)',
    outlineOffset: '2px',
  },
  formInput: {
    width: '100%',
    padding: '10px 12px',
    background: '#081320',
    border: '2px solid #41617b',
    borderRadius: 6,
    color: '#edf6ff',
    fontSize: 14,
    outline: 'none',
    boxSizing: 'border-box',
  },
  formSelect: {
    padding: '10px 12px',
    background: '#081320',
    border: '2px solid #41617b',
    borderRadius: 6,
    color: '#edf6ff',
    fontSize: 14,
    outline: 'none',
    minWidth: 80,
  },
};
