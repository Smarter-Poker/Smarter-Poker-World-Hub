import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import styles from './PlayerSurvey.module.css';

// Only ranges whose choices form an ordered scale. Keep the original answer IDs.
const scales = new Set([
  'household_size', 'gaming_hours', 'entertainment_spend', 'gaming_spend',
  'years_playing', 'live_frequency', 'bankroll_range', 'study_habits',
]);

function Scale({ label, options, value, onChange, compact = false }) {
  const current = options.findIndex((option) => option.id === value);
  const position = current < 0 ? 0 : current;
  const choose = (index) => onChange(options[index].id);
  return (
    <div className={styles.scale}>
      <div className={styles.line}>
        <strong>{compact ? label : 'Drag Or Tap To Choose'}</strong>
        {compact ? (
          <select className={styles.pick} aria-label={label} value={value ?? ''}
            onChange={(event) => onChange(event.target.value)}>
            <option disabled value="">Choose</option>
            {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        ) : <output key={current}>{options[current]?.label ?? 'Choose'}</output>}
      </div>
      <input type="range" className={styles.range} aria-label={label}
        min={1} max={options.length} step={1} value={position + 1}
        aria-valuetext={options[current]?.label ?? 'No Answer Yet'}
        style={{ '--fill': (position / (options.length - 1)) * 100 + '%' }}
        onChange={(event) => choose(Number(event.target.value) - 1)}
        onClick={(event) => {
          // A tap on the initial thumb emits no native change event.
          if (current < 0) choose(Number(event.currentTarget.value) - 1);
        }}
      />
      {compact ? (
        <div aria-hidden="true" className={styles.ends}>
          <span>{options[0].label}</span><span>{options[options.length - 1].label}</span>
        </div>
      ) : (
        <div className={styles.stops} data-numeric={typeof options[0].id === 'number'}>
          {options.map((option, index) => (
            <button type="button" className="sd-button" key={option.id}
              aria-pressed={current === index} onClick={() => choose(index)}>
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PostalCode({ question, value, onChange, country }) {
  const [letters, setLetters] = useState(
    () => ['CA', 'GB', 'OTHER'].includes(country) || /[a-z]/i.test(value),
  );
  const field = useRef(null);
  return (
    <div className={styles.postal}>
      <input className={styles.field} ref={field} type="text" aria-label={question.prompt}
        autoComplete="postal-code" inputMode={letters ? 'text' : 'numeric'}
        autoCapitalize="characters" spellCheck={false} placeholder="ZIP Or Postal Code"
        value={value} maxLength={question.maxLength} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="sd-button" onClick={() => {
        // The country question may come later in a shuffled session.
        setLetters(!letters);
        field.current.inputMode = letters ? 'numeric' : 'text';
        field.current.focus();
      }}>{letters ? 'Use Keypad' : 'Use Letters'}</button>
    </div>
  );
}

export default function SurveyAnswer(props) {
  const { question, value, onChange } = props;
  const decline = question.options?.find((option) => option.id === 'prefer_not');
  if (!decline) return <AnswerControl {...props} />;

  // A refusal replaces the answer. It is never a slider stop, ZIP or additional selection.
  const multi = question.type === 'multi';
  const selected = multi ? value.includes(decline.id) : value === decline.id;
  const empty = multi ? [] : '';
  const options = question.options.filter((option) => option.id !== decline.id);
  return (
    <>
      <AnswerControl {...props} question={{ ...question, options }} value={selected ? empty : value} />
      <div className={styles.options}>
        <button type="button" className={'sd-button ' + styles.choice} style={{ gridColumn: '1 / -1' }}
          aria-label={decline.label} aria-pressed={selected}
          onClick={() => onChange(multi ? [decline.id] : decline.id)}>
          <span aria-hidden="true" className={styles.radio}>
            {selected && <Check size={16} strokeWidth={3} />}
          </span>
          {decline.label}
        </button>
      </div>
    </>
  );
}

function AnswerControl({ question, value, country, onChange }) {
  const { id, type, options, prompt } = question;
  if (id === 'postal_code') return <PostalCode {...{ question, country, value, onChange }} />;
  if (type === 'open' || type === 'text') {
    const props = {
      className: styles.field, 'aria-label': prompt, value, maxLength: question.maxLength,
      onChange: (event) => onChange(event.target.value),
    };
    return type === 'open' ? (
      <>
        <div className={styles.line}>
          <span>Use At Least Three Words Of Your Own.</span>
          <span>{value.length}/{question.maxLength}</span>
        </div>
        <textarea {...props} rows={4} placeholder="Share Your Thoughts" />
      </>
    ) : <input {...props} type="text" placeholder="Casino Or Card Room" />;
  }

  if (type === 'grid') return (
    <div>
      <p>Drag Each Slider Or Choose From Its Menu.</p>
      {question.rows.map((row) => (
        <Scale key={row.id} compact label={row.label} options={question.columns}
          value={value[row.id]} onChange={(choice) => onChange({ ...value, [row.id]: choice })} />
      ))}
    </div>
  );
  if (type === 'slider') {
    const ratings = Array.from({ length: question.max - question.min + 1 }, (_, index) => ({
      id: question.min + index, label: String(question.min + index),
    }));
    return <Scale label={prompt} options={ratings} value={value} onChange={onChange} />;
  }
  if (scales.has(id)) return <Scale label={prompt} options={options} value={value} onChange={onChange} />;
  if (id === 'region') return (
    <select className={styles.field} aria-label={prompt} value={value}
      onChange={(event) => onChange(event.target.value)}>
      <option disabled value="">Choose A State Or Region</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  );

  const multi = type === 'multi';
  const exclusive = (choice) => choice === 'none' || choice === 'none_extra';
  return (
    <div className={styles.options} role="group" aria-label={prompt}>
      {options.map((option) => {
        const selected = multi ? value.includes(option.id) : value === option.id;
        return (
          <button type="button" key={option.id} className={'sd-button ' + styles.choice}
            aria-pressed={selected} onClick={() => {
              if (!multi) onChange(option.id);
              else if (selected) onChange(value.filter((item) => item !== option.id));
              else if (exclusive(option.id)) onChange([option.id]);
              else onChange([...value.filter((item) => !exclusive(item)), option.id]);
            }}>
            <span aria-hidden="true" className={multi ? styles.switch : styles.radio}>
              {!multi && selected && <Check size={16} strokeWidth={3} />}
            </span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
