import {
  Atom,
  BookOpen,
  Calculator,
  Code2,
  FlaskConical,
  Zap,
  type LucideIcon,
} from "lucide-react";

export interface SubjectVisual {
  icon: LucideIcon;
  tileBg: string;
  tileColor: string;
  tintBg: string;
  codeBg: string;
  codeText: string;
  barHex: string;
  pctColor: string;
}

export function getSubjectVisual(
  subject: { code: string; name: string },
  idx = 0
): SubjectVisual {
  const code = subject.code.toUpperCase();
  const name = subject.name.toLowerCase();

  if (code.includes("PH") || name.includes("physics")) {
    return {
      icon: Atom,
      tileBg: "bg-emerald-50",
      tileColor: "text-emerald-600",
      tintBg: "from-emerald-50/70 to-transparent",
      codeBg: "bg-emerald-50 border-emerald-200/70",
      codeText: "text-emerald-800",
      barHex: "#10B981",
      pctColor: "text-emerald-600",
    };
  }
  if (
    code.includes("-M") ||
    name.includes("math") ||
    name.includes("algebra") ||
    name.includes("calculus")
  ) {
    return {
      icon: Calculator,
      tileBg: "bg-amber-50",
      tileColor: "text-amber-600",
      tintBg: "from-amber-50/80 to-transparent",
      codeBg: "bg-amber-50 border-amber-200/70",
      codeText: "text-amber-800",
      barHex: "#F59E0B",
      pctColor: "text-amber-600",
    };
  }
  if (
    code.includes("EE") ||
    name.includes("electrical") ||
    name.includes("electronics")
  ) {
    return {
      icon: Zap,
      tileBg: "bg-yellow-50",
      tileColor: "text-yellow-700",
      tintBg: "from-yellow-50/80 to-transparent",
      codeBg: "bg-yellow-50 border-yellow-200/80",
      codeText: "text-yellow-800",
      barHex: "#EAB308",
      pctColor: "text-yellow-700",
    };
  }
  if (
    code.includes("CS") ||
    code.includes("IT") ||
    name.includes("programming") ||
    name.includes("data") ||
    name.includes("computer")
  ) {
    return {
      icon: Code2,
      tileBg: "bg-[#EEF2FF]",
      tileColor: "text-[#5B4DFF]",
      tintBg: "from-[#EEF2FF]/80 to-transparent",
      codeBg: "bg-[#EEF2FF] border-indigo-200/70",
      codeText: "text-[#5B4DFF]",
      barHex: "#5B4DFF",
      pctColor: "text-[#5B4DFF]",
    };
  }
  if (code.includes("CH") || name.includes("chem")) {
    return {
      icon: FlaskConical,
      tileBg: "bg-rose-50",
      tileColor: "text-rose-600",
      tintBg: "from-rose-50/75 to-transparent",
      codeBg: "bg-rose-50 border-rose-200/70",
      codeText: "text-rose-700",
      barHex: "#F43F5E",
      pctColor: "text-rose-600",
    };
  }

  const fallbacks: SubjectVisual[] = [
    {
      icon: BookOpen,
      tileBg: "bg-sky-50",
      tileColor: "text-sky-600",
      tintBg: "from-sky-50/75 to-transparent",
      codeBg: "bg-sky-50 border-sky-200/70",
      codeText: "text-sky-800",
      barHex: "#0284C7",
      pctColor: "text-sky-600",
    },
    {
      icon: BookOpen,
      tileBg: "bg-teal-50",
      tileColor: "text-teal-600",
      tintBg: "from-teal-50/75 to-transparent",
      codeBg: "bg-teal-50 border-teal-200/70",
      codeText: "text-teal-800",
      barHex: "#0D9488",
      pctColor: "text-teal-600",
    },
    {
      icon: BookOpen,
      tileBg: "bg-amber-50",
      tileColor: "text-amber-600",
      tintBg: "from-amber-50/80 to-transparent",
      codeBg: "bg-amber-50 border-amber-200/70",
      codeText: "text-amber-800",
      barHex: "#F59E0B",
      pctColor: "text-amber-600",
    },
  ];
  return fallbacks[idx % fallbacks.length];
}
