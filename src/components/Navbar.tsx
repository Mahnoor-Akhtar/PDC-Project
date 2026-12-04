import React, { useState } from 'react';
import { NavTab, useSystemStore } from '../store/useSystemStore';
import {
  CpuBrandIcon,
  NavArchitectureIcon,
  NavArenaIcon,
  NavHomeIcon,
  NavProblemIcon,
  NavResultsIcon,
  NavSimulatorIcon,
  ProfileUserIcon,
} from './Icons';
import './Navbar.css';

export type { NavTab };
export type TabAccentColor = 'cyan' | 'magenta' | 'violet' | 'lime';

interface NavItemConfig {
  id: NavTab;
  label: string;
  accent: TabAccentColor;
  shortcut: string;
  Icon: React.FC<{ className?: string; size?: number }>;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', label: 'Home', accent: 'cyan', shortcut: '1', Icon: NavHomeIcon },
  { id: 'problem', label: 'Problem', accent: 'magenta', shortcut: '2', Icon: NavProblemIcon },
  { id: 'architecture', label: 'Architecture', accent: 'violet', shortcut: '3', Icon: NavArchitectureIcon },
  { id: 'simulator', label: 'Simulator', accent: 'lime', shortcut: '4', Icon: NavSimulatorIcon },
  { id: 'arena', label: 'Arena', accent: 'magenta', shortcut: '5', Icon: NavArenaIcon },
  { id: 'results', label: 'Results', accent: 'cyan', shortcut: '6', Icon: NavResultsIcon },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Navbar: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeTab = useSystemStore((s) => s.activeTab);
  const setActiveTab = useSystemStore((s) => s.setActiveTab);
  const systemInfo = useSystemStore((s) => s.systemInfo);
  const profile = useSystemStore((s) => s.profile);
  const profileOpen = useSystemStore((s) => s.profileOpen);
  const setProfileOpen = useSystemStore((s) => s.setProfileOpen);

  const handleSelect = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const initials = getInitials(profile.name);

  return (
    <header className="navbar-wrapper">
      <nav className="navbar-pill" aria-label="Primary Navigation">
        {/* Brand */}
        <button
          type="button"
          className="navbar-brand"
          onClick={() => handleSelect('home')}
          aria-label="PDSLB Home"
        >
          <span className="navbar-brand-icon">
            <CpuBrandIcon size={38} />
          </span>
          <span className="navbar-brand-text">
            <span className="navbar-brand-title">PDSLB</span>
            <span className="navbar-brand-subtitle">CS-424 Project</span>
          </span>
        </button>

        <span className="navbar-divider navbar-divider--left" aria-hidden="true" />

        {/* Desktop & Tablet Nav Links */}
        <ul className="navbar-links">
          {NAV_ITEMS.map(({ id, label, accent, shortcut, Icon }) => {
            const isActive = activeTab === id;
            return (
              <li key={id} className="navbar-link-item">
                <button
                  type="button"
                  data-accent={accent}
                  className={`navbar-link-btn ${isActive ? 'is-active' : ''}`}
                  onClick={() => handleSelect(id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={`${label} (Shortcut: ${shortcut})`}
                >
                  <Icon className="navbar-link-icon" size={20} />
                  <span className="navbar-link-label">{label}</span>
                  {isActive && <span className="navbar-active-indicator" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>

        <span className="navbar-divider navbar-divider--right" aria-hidden="true" />

        {/* Right Actions */}
        <div className="navbar-actions">
          <span
            className="navbar-cores-pill"
            title={
              systemInfo
                ? `${systemInfo.logicalCores} logical cores detected (${systemInfo.platform})`
                : 'Detecting CPU cores...'
            }
          >
            Cores: <strong>{systemInfo ? systemInfo.logicalCores : '...'}</strong>
          </span>

          <button
            type="button"
            className={`navbar-profile-btn ${profileOpen ? 'is-active' : ''}`}
            onClick={() => setProfileOpen(!profileOpen)}
            aria-label="User Profile"
            aria-expanded={profileOpen}
            title={profile.name.trim() ? `Profile: ${profile.name}` : 'Open Profile'}
          >
            {initials ? (
              <span className="navbar-profile-initials">{initials}</span>
            ) : (
              <ProfileUserIcon size={22} />
            )}
          </button>

          <button
            type="button"
            className="navbar-mobile-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            <span className={`hamburger-line ${mobileMenuOpen ? 'open' : ''}`} />
            <span className={`hamburger-line ${mobileMenuOpen ? 'open' : ''}`} />
            <span className={`hamburger-line ${mobileMenuOpen ? 'open' : ''}`} />
          </button>
        </div>
      </nav>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <div className="navbar-mobile-drawer" role="menu">
          {NAV_ITEMS.map(({ id, label, accent, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                data-accent={accent}
                className={`navbar-mobile-item ${isActive ? 'is-active' : ''}`}
                onClick={() => handleSelect(id)}
              >
                <Icon className="navbar-mobile-icon" size={18} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
