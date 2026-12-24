'use client';

import { ArrowRight } from 'lucide-react';

const VARIANTS = {
  accent: 'hp-btn is-accent',
  ink: 'hp-btn',
  ghost: 'hp-btn is-ghost',
  ondark: 'hp-btn is-ondark',
};

export default function CtaButton({
  href = '#contact',
  location = 'unknown',
  variant = 'accent',
  children,
}) {
  return (
    <a
      className={VARIANTS[variant] || VARIANTS.accent}
      href={href}
      data-track-start={location}
    >
      {children}
      <ArrowRight size={18} aria-hidden="true" />
    </a>
  );
}
