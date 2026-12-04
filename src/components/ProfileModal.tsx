import React from 'react';
import { useSystemStore } from '../store/useSystemStore';
import { ProfileUserIcon } from './Icons';
import './ProfileModal.css';

/**
 * Neon glass popover/modal for student/researcher profile details
 * persisted in Zustand + localStorage for later use in Results/Export.
 */
export const ProfileModal: React.FC = () => {
  const profileOpen = useSystemStore((s) => s.profileOpen);
  const setProfileOpen = useSystemStore((s) => s.setProfileOpen);
  const profile = useSystemStore((s) => s.profile);
  const setProfile = useSystemStore((s) => s.setProfile);
  const systemInfo = useSystemStore((s) => s.systemInfo);

  if (!profileOpen) return null;

  const memoryLabel =
    systemInfo?.deviceMemoryGB !== null && systemInfo?.deviceMemoryGB !== undefined
      ? `${systemInfo.deviceMemoryGB} GB`
      : 'N/A';

  return (
    <div
      className="profile-backdrop"
      onClick={() => setProfileOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Profile and System Info"
    >
      <div
        className="profile-popover neon-border-card flow-cyan"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="profile-header">
          <span className="profile-avatar">
            <ProfileUserIcon size={24} />
          </span>
          <div>
            <h3 className="profile-name">
              {profile.name.trim() || 'Student Profile'}
            </h3>
            <p className="profile-sub">
              {profile.rollNo.trim() ? `Roll: ${profile.rollNo}` : 'CS-424 PDSLB Project'}
            </p>
          </div>
          <button
            type="button"
            className="profile-close-btn"
            onClick={() => setProfileOpen(false)}
            aria-label="Close profile panel"
          >
            &times;
          </button>
        </div>

        <div className="profile-divider" />

        <form
          className="profile-form"
          onSubmit={(e) => {
            e.preventDefault();
            setProfileOpen(false);
          }}
        >
          <label className="profile-field">
            <span>Name</span>
            <input
              type="text"
              value={profile.name}
              onChange={(e) => setProfile({ name: e.target.value })}
              placeholder="e.g. Ali Noor"
              maxLength={60}
            />
          </label>

          <label className="profile-field">
            <span>Roll No</span>
            <input
              type="text"
              value={profile.rollNo}
              onChange={(e) => setProfile({ rollNo: e.target.value })}
              placeholder="e.g. 22K-4102"
              maxLength={32}
            />
          </label>

          <label className="profile-field">
            <span>Group</span>
            <input
              type="text"
              value={profile.group}
              onChange={(e) => setProfile({ group: e.target.value })}
              placeholder="e.g. Group A"
              maxLength={32}
            />
          </label>

          {systemInfo && (
            <div className="profile-sys-meta">
              <div>
                <span>OS / Browser</span>
                <strong>
                  {systemInfo.platform} &bull; {systemInfo.browser}
                </strong>
              </div>
              <div>
                <span>RAM / Cores</span>
                <strong>
                  {memoryLabel} &bull; {systemInfo.logicalCores} cores
                </strong>
              </div>
            </div>
          )}

          <div className="profile-actions">
            <button
              type="button"
              className="profile-btn-clear"
              onClick={() => setProfile({ name: '', rollNo: '', group: '' })}
            >
              Clear
            </button>
            <button type="submit" className="profile-btn-save neon-flow-box flow-cyan">
              Save &amp; Close
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
