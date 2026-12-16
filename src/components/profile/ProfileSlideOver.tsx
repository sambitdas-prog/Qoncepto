"use client";

import React, { useEffect } from "react";
import { ChevronLeft, X } from "lucide-react";
import { ProfileAcademicView } from "./ProfileAcademicView";
import { ProfileEditView } from "./ProfileEditView";
import { ProfileFeedbackView } from "./ProfileFeedbackView";
import { ProfileMainView } from "./ProfileMainView";
import { ProfileSecurityTab } from "./ProfileSecurityTab";
import { ProfileSessionView } from "./ProfileSessionView";
import { ProfileSubjectsTab } from "./ProfileSubjectsTab";
import {
  useStudentProfile,
  type ProfileView,
} from "./StudentProfileContext";

const VIEW_TITLES: Record<ProfileView, string> = {
  main: "Profile",
  "edit-profile": "Edit Profile",
  subjects: "Subject Progression",
  academic: "Academic Stream",
  security: "Change Password",
  session: "Manage Devices",
  feedback: "Help & Feedback",
};

export function ProfileSlideOver() {
  const { isOpen, currentView, setCurrentView, closeProfile } =
    useStudentProfile();

  // Escape key listener & body scroll-lock while drawer is open
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeProfile();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, closeProfile]);

  const isMain = currentView === "main";

  return (
    <div
      className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${
        isOpen ? "visible" : "invisible pointer-events-none"
      }`}
      aria-hidden={!isOpen}
    >
      {/* Desktop: Subtle Backdrop Blur | Phone: Full-Screen Right-Slide Page */}
      <div
        onClick={closeProfile}
        className={`hidden md:block absolute inset-0 bg-slate-900/25 backdrop-blur-[2px] transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Mobile: Full-Screen Separate Page sliding in from right | Desktop: Right Slide-Over Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Student Profile"
        className={`absolute inset-0 md:inset-auto md:right-0 md:top-0 md:bottom-0 w-full md:max-w-[430px] rounded-none md:rounded-tl-[28px] md:rounded-bl-[28px] overflow-hidden bg-[#F8FAFC] md:bg-gradient-to-b md:from-[#FFFDF9] md:via-[#FAF9FC] md:to-[#F5F3FB] md:border-l md:border-slate-200/70 md:shadow-2xl flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Soft top-right warm glow (Desktop drawer accent) */}
        <div className="hidden md:block pointer-events-none absolute -top-16 -right-16 w-52 h-52 rounded-full bg-gradient-to-b from-amber-300/20 via-orange-200/10 to-transparent blur-3xl" />

        {/* Mobile Native Page Header (< md) */}
        <div className="md:hidden relative z-10 px-4 pt-3.5 pb-3 bg-white border-b border-[#E2E8F0]/80 shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (isMain) {
                closeProfile();
              } else {
                setCurrentView("main");
              }
            }}
            aria-label={isMain ? "Back to workspace" : "Back to profile"}
            className="inline-flex items-center gap-1 py-1.5 px-2 -ml-2 rounded-xl text-xs font-bold text-[#171B2A] active:bg-slate-100 transition-colors cursor-pointer touch-manipulation"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <h2 className="text-[15px] font-extrabold tracking-[-0.015em] text-[#171B2A] truncate">
            {VIEW_TITLES[currentView]}
          </h2>

          <span aria-hidden="true" className="w-12 shrink-0" />
        </div>

        {/* Desktop Drawer Header (>= md) */}
        <div className="hidden md:flex relative z-10 px-6 pt-5 pb-3 shrink-0 items-center justify-between gap-3">
          {isMain ? (
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Profile
            </h2>
          ) : (
            <button
              type="button"
              onClick={() => setCurrentView("main")}
              className="inline-flex items-center gap-1.5 py-1 px-2.5 -ml-2.5 rounded-xl text-xs font-bold text-slate-700 hover:text-slate-900 hover:bg-white/90 border border-transparent hover:border-slate-200/80 transition-all duration-200 ease-out cursor-pointer hover:-translate-x-0.5 hover:scale-[1.02] active:scale-95 shadow-2xs"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
          )}

          {!isMain && (
            <h3 className="text-sm font-extrabold text-slate-800 truncate">
              {VIEW_TITLES[currentView]}
            </h3>
          )}

          <button
            type="button"
            onClick={closeProfile}
            aria-label="Close profile panel"
            className="w-8 h-8 rounded-full border border-slate-200/80 bg-white/90 hover:bg-white text-slate-400 hover:text-slate-700 shadow-2xs flex items-center justify-center transition-all duration-200 ease-out cursor-pointer hover:scale-110 hover:shadow-xs active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body Content with Smooth Redirection Transition */}
        <div className="relative z-10 flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-2">
          {isOpen && (
            <div key={currentView} className="animate-profile-view">
              {currentView === "main" && <ProfileMainView />}
              {currentView === "edit-profile" && <ProfileEditView />}
              {currentView === "subjects" && <ProfileSubjectsTab />}
              {currentView === "academic" && <ProfileAcademicView />}
              {currentView === "security" && <ProfileSecurityTab />}
              {currentView === "session" && <ProfileSessionView />}
              {currentView === "feedback" && <ProfileFeedbackView />}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
