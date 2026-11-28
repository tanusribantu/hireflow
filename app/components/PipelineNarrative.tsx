'use client';

import { useEffect, useRef } from 'react';
import styles from './PipelineNarrative.module.css';

const stageCopy = [
  {
    title: 'New',
    text: 'You apply, it lands — already pre-scored on the other side.',
  },
  {
    title: 'Screening',
    text: 'Where most portals go quiet, HireFlow shows a reason instead.',
  },
  {
    title: 'Interview',
    text: 'A stage change is confirmation, not a guess.',
  },
  {
    title: 'Offer',
    text: 'An offer, or a reason — never silence.',
  },
];

const N = 4;
const ITEM_H = 150;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function yForP(progress: number) {
  return 20 + 80 * clamp(progress, 0, 3);
}

export default function PipelineNarrative() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const queueInnerRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Array<HTMLDivElement | null>>([]);
  const ticksRef = useRef<Array<SVGLineElement | null>>([]);
  const labelsRef = useRef<Array<SVGTextElement | null>>([]);
  const dotPrimaryRef = useRef<SVGCircleElement | null>(null);
  const dotDrop2Ref = useRef<SVGCircleElement | null>(null);
  const dotDrop3Ref = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const render = (p: number) => {
      if (!queueInnerRef.current) {
        return;
      }

      queueInnerRef.current.style.transform = `translateY(${-(p * ITEM_H) + 150}px)`;

      itemsRef.current.forEach((el) => {
        if (!el) {
          return;
        }
        const i = Number(el.dataset.i);
        const dist = Math.abs(i - p);
        const opacity = clamp(1 - dist * 0.5, 0.16, 1);
        const colorT = clamp(1 - dist * 0.85, 0, 1);
        const h3 = el.querySelector('h3');
        const pEl = el.querySelector('p');

        if (h3) {
          h3.style.opacity = String(opacity);
          h3.style.color = `color-mix(in srgb, var(--ink) ${colorT * 100}%, var(--ink-faint))`;
        }

        if (pEl) {
          pEl.style.opacity = String(opacity);
        }
      });

      ticksRef.current.forEach((tick, i) => {
        if (!tick) {
          return;
        }
        const lit = clamp((p - (i - 0.3)) / 0.6, 0, 1) > 0.5;
        tick.setAttribute('stroke', lit ? 'var(--blue)' : 'var(--ink-faint)');
      });

      labelsRef.current.forEach((label, i) => {
        if (!label) {
          return;
        }
        const lit = clamp((p - (i - 0.3)) / 0.6, 0, 1) > 0.5;
        label.setAttribute('fill', lit ? 'var(--ink)' : 'var(--ink-faint)');
      });

      if (dotPrimaryRef.current) {
        const yP = yForP(p);
        const goldT = clamp((p - 2.5) / 0.5, 0, 1);
        dotPrimaryRef.current.setAttribute('cy', String(yP));
        dotPrimaryRef.current.setAttribute('fill', `color-mix(in srgb, var(--gold) ${goldT * 100}%, var(--blue))`);
      }

      if (dotDrop2Ref.current) {
        const y2 = yForP(Math.min(p, 1));
        const op2 = p <= 1 ? 1 : clamp(1 - (p - 1) * 3, 0, 1);
        dotDrop2Ref.current.setAttribute('cy', String(y2));
        dotDrop2Ref.current.setAttribute('opacity', String(op2));
      }

      if (dotDrop3Ref.current) {
        const y3 = yForP(Math.min(p, 2));
        const op3 = p <= 2 ? 1 : clamp(1 - (p - 2) * 3, 0, 1);
        dotDrop3Ref.current.setAttribute('cy', String(y3));
        dotDrop3Ref.current.setAttribute('opacity', String(op3));
      }
    };

    if (!reduced) {
      const onScroll = () => {
        const scroller = scrollerRef.current;
        if (!scroller) {
          return;
        }

        const rect = scroller.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        const progress = clamp(-rect.top / total, 0, 1);
        render(progress * (N - 1));
      };

      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();

      return () => {
        window.removeEventListener('scroll', onScroll);
      };
    }

    render(N - 1);
  }, []);

  return (
    <>
      <div className={styles.pad} />

      <div className={styles.scroller} ref={scrollerRef}>
        <div className={styles.pin}>
          <div className={styles.diagramWrap}>
            <svg viewBox="0 0 240 285" width="100%" role="img" aria-label="Hiring funnel pipeline">
              <path d="M40,20 L200,20 L150,260 L90,260 Z" fill="none" stroke="var(--line)" strokeWidth="1.5" />

              <line ref={(node) => { ticksRef.current[0] = node; }} x1="40" y1="20" x2="200" y2="20" stroke="var(--ink-faint)" strokeWidth="1.5" />
              <line ref={(node) => { ticksRef.current[1] = node; }} x1="56.7" y1="100" x2="183.3" y2="100" stroke="var(--ink-faint)" strokeWidth="1" />
              <line ref={(node) => { ticksRef.current[2] = node; }} x1="73.3" y1="180" x2="166.7" y2="180" stroke="var(--ink-faint)" strokeWidth="1" />
              <line ref={(node) => { ticksRef.current[3] = node; }} x1="90" y1="255" x2="150" y2="255" stroke="var(--ink-faint)" strokeWidth="1" />

              <text ref={(node) => { labelsRef.current[0] = node; }} x="210" y="24" fontSize="11" fill="var(--ink-faint)">New</text>
              <text ref={(node) => { labelsRef.current[1] = node; }} x="188" y="104" fontSize="11" fill="var(--ink-faint)">Screening</text>
              <text ref={(node) => { labelsRef.current[2] = node; }} x="170" y="184" fontSize="11" fill="var(--ink-faint)">Interview</text>
              <text ref={(node) => { labelsRef.current[3] = node; }} x="152" y="259" fontSize="11" fill="var(--ink-faint)">Offer</text>

              <circle ref={dotDrop2Ref} cx="90" cy="20" r="5" fill="var(--blue)" />
              <circle ref={dotDrop3Ref} cx="150" cy="20" r="5" fill="var(--blue)" />
              <circle ref={dotPrimaryRef} cx="120" cy="20" r="6" fill="var(--blue)" />
            </svg>
          </div>

          <div className={styles.queueMask}>
            <div className={styles.queueInner} ref={queueInnerRef}>
              {stageCopy.map((stage, index) => (
                <div
                  key={stage.title}
                  ref={(node) => {
                    itemsRef.current[index] = node;
                  }}
                  className={styles.qItem}
                  data-i={index}
                >
                  <h3 className={styles.serif}>{stage.title}</h3>
                  <p>{stage.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.pad} />
    </>
  );
}
