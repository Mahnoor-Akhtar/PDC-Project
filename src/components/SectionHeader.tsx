import React from 'react';
import './SectionHeader.css';

interface SectionHeaderProps {
  leading: string;
  accent: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({ leading, accent }) => (
  <div className="section-title-bar">
    <span className="section-title-wing section-title-wing--left" aria-hidden="true">
      <span className="section-wing-line" />
      <span className="section-wing-diamond" />
    </span>

    <h1 className="section-title-heading">
      <span className="section-title-leading">{leading} </span>
      <span className="section-title-accent">{accent}</span>
    </h1>

    <span className="section-title-wing section-title-wing--right" aria-hidden="true">
      <span className="section-wing-diamond" />
      <span className="section-wing-line" />
    </span>
  </div>
);
