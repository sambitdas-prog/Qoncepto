"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  changePasswordInProfileAction,
  requestPasswordResetAction,
  verifyPasswordRecoveryOtpAction,
} from "@/app/(auth)/actions";
import {
  getPasswordStrengthInfo,
  otpVerifySchema,
} from "@/lib/validation/auth";
import { changePasswordInProfileSchema } from "@/lib/validation/profile";
import { useStudentProfile } from "./StudentProfileContext";

export function ProfileSecurityTab() {
  const router = useRouter();
  const { student, setCurrentView } = useStudentProfile();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [recoveryOtpMode, setRecoveryOtpMode] = useState(false);
  const [recoveryOtp, setRecoveryOtp] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const pwdStrength = getPasswordStrengthInfo(newPassword);
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const parsed = changePasswordInProfileSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ||
          "Please check your password entries."
      );
      return;
    }

    try {
      setSubmitting(true);

      const result = await changePasswordInProfileAction({
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        confirmPassword: parsed.data.confirmPassword,
        deviceInfo:
          typeof navigator !== "undefined"
            ? navigator.userAgent
            : "Web Browser",
      });

      if (!result.ok) {
        setError(result.error || "Unable to update password right now.");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccessMsg(
        "Your password was updated and all other sessions were revoked."
      );
      router.refresh();
      setTimeout(() => {
        setCurrentView("main");
      }, 900);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update password right now."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!student.email) {
      setError("No verified email is linked to send a recovery code.");
      return;
    }

    setError("");
    setSuccessMsg("");

    try {
      setSendingReset(true);
      const result = await requestPasswordResetAction(student.email);

      if (!result.ok) {
        setError(result.error || "Could not send recovery code.");
        return;
      }

      setRecoveryOtpMode(true);
      setRecoveryOtp("");
      setResendCooldown(60);
      setSuccessMsg(
        `6-digit recovery code sent to ${student.email}. Enter it below to reset your password.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send recovery code."
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleVerifyRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student.email) {
      setError("No verified email is linked to this account.");
      return;
    }

    setError("");
    setSuccessMsg("");

    const parsed = otpVerifySchema.safeParse({
      identifier: student.email,
      token: recoveryOtp.replace(/\D/g, ""),
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ||
          "Please enter the complete 6-digit recovery code."
      );
      return;
    }

    try {
      setVerifyingOtp(true);
      const result = await verifyPasswordRecoveryOtpAction({
        email: student.email,
        token: parsed.data.token,
        deviceInfo:
          typeof navigator !== "undefined"
            ? navigator.userAgent
            : "Web Browser",
      });

      if (!result.ok) {
        setError(
          result.error || "Invalid or expired 6-digit recovery code."
        );
        return;
      }

      router.push("/reset-password");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify recovery code right now."
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {student.hasPasswordAuth ? (
        <section className="rounded-3xl bg-white p-5 border border-slate-100 shadow-[0_4px_20px_-4px_rgba(23,27,42,0.04)]">
          <div className="flex items-center gap-2 mb-3.5">
            <div className="w-7 h-7 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-extrabold text-slate-900">
                Change Password
              </h4>
              <p className="text-[11px] text-slate-400 font-medium">
                Update your credentials in place
              </p>
            </div>
          </div>

          {recoveryOtpMode ? (
            <form onSubmit={handleVerifyRecoveryOtp} className="space-y-3">
              {error && (
                <div className="flex items-start gap-2 rounded-2xl bg-rose-50 border border-rose-200/80 p-3 text-[11px] font-semibold text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="profile-recovery-otp"
                    className="text-[11px] font-bold text-slate-700"
                  >
                    6-Digit Recovery Code
                  </label>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || sendingReset}
                    onClick={() => void handleSendResetEmail()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-600 hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>
                      {resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : "Resend code"}
                    </span>
                  </button>
                </div>
                <input
                  id="profile-recovery-otp"
                  name="recovery-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={recoveryOtp}
                  onChange={(e) => {
                    setError("");
                    setRecoveryOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                  }}
                  placeholder="Enter 6-digit code"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-center tracking-[0.4em] text-sm font-extrabold text-slate-900 focus:border-purple-500 focus:bg-white focus:outline-none transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryOtpMode(false);
                    setRecoveryOtp("");
                    setError("");
                    setSuccessMsg("");
                  }}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifyingOtp || recoveryOtp.length !== 6}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <span>Verify &amp; Reset Password</span>
                  )}
                </button>
              </div>
            </form>
          ) : (
          <form onSubmit={handlePasswordChange} className="space-y-3">
            {error && (
              <div className="flex items-start gap-2 rounded-2xl bg-rose-50 border border-rose-200/80 p-3 text-[11px] font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Current Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-700">
                  Current Password
                </label>
                {student.email && (
                  <button
                    type="button"
                    onClick={() => void handleSendResetEmail()}
                    disabled={sendingReset || submitting}
                    className="text-[11px] font-semibold text-purple-600 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {sendingReset ? "Sending..." : "Forgot password?"}
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showCurrent ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => {
                    setError("");
                    setSuccessMsg("");
                    setCurrentPassword(e.target.value);
                  }}
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-3 pr-9 py-2 text-xs font-semibold text-slate-900 focus:border-purple-500 focus:bg-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={
                    showCurrent
                      ? "Hide current password"
                      : "Show current password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showCurrent ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showNew ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setError("");
                    setSuccessMsg("");
                    setNewPassword(e.target.value);
                  }}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-3 pr-9 py-2 text-xs font-semibold text-slate-900 focus:border-purple-500 focus:bg-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={
                    showNew ? "Hide new password" : "Show new password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showNew ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {pwdStrength && (
                <div className="mt-1.5 space-y-1">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((segment) => (
                      <div
                        key={segment}
                        className={`h-1 rounded-full transition-colors ${
                          segment <= pwdStrength.score
                            ? pwdStrength.barColorClass
                            : "bg-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`text-[10px] font-semibold ${pwdStrength.colorClass}`}>
                    {pwdStrength.text}
                  </p>
                </div>
              )}
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    setError("");
                    setSuccessMsg("");
                    setConfirmPassword(e.target.value);
                  }}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-3 pr-9 py-2 text-xs font-semibold text-slate-900 focus:border-purple-500 focus:bg-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={
                    showConfirm
                      ? "Hide confirmation password"
                      : "Show confirmation password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showConfirm ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {passwordsMatch && (
                <p className="mt-1 text-[10px] font-semibold text-emerald-600">
                  Passwords match
                </p>
              )}
              {passwordsMismatch && (
                <p className="mt-1 text-[10px] font-semibold text-rose-500">
                  Passwords do not match
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCurrentView("main")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-all duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-md active:scale-95 cursor-pointer disabled:opacity-50 disabled:hover:scale-100 disabled:hover:translate-y-0"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Updating...</span>
                  </>
                ) : (
                  <span>Update Password</span>
                )}
              </button>
            </div>
          </form>
          )}
        </section>
      ) : (
        <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-[0_4px_20px_-4px_rgba(23,27,42,0.04)]">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-xs font-extrabold text-slate-900">
                Google OAuth Protection
              </h4>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                You signed in using Google ({student.email}). Passwords and
                session access keys are authenticated through Google.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
