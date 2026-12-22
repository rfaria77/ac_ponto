import React from "react";
import { Moon, Sun } from "lucide-react";

export type TemaApp = "escuro" | "claro";

interface BotaoTemaProps {
  tema: TemaApp;
  onAlternar: () => void;
  variant?: "icon" | "pill" | "sidebar";
  className?: string;
}

export function BotaoTema({
  tema,
  onAlternar,
  variant = "icon",
  className = "",
}: BotaoTemaProps) {
  const isClaro = tema === "claro";
  const label = isClaro ? "Tema escuro" : "Tema claro";
  const titulo = isClaro ? "Alternar para tema escuro" : "Alternar para tema claro";

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={onAlternar}
        title={titulo}
        aria-label={titulo}
        className={`w-full py-2 px-3 rounded-lg transition-colors flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent hover:border-slate-700/60 cursor-pointer ${className}`}
      >
        <span className="flex items-center gap-2">
          {isClaro ? (
            <Moon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <span>{label}</span>
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {isClaro ? "Claro" : "Escuro"}
        </span>
      </button>
    );
  }

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={onAlternar}
        title={titulo}
        aria-label={titulo}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors cursor-pointer ${className}`}
      >
        {isClaro ? (
          <Moon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        ) : (
          <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        )}
        <span>{isClaro ? "Escuro" : "Claro"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onAlternar}
      title={titulo}
      aria-label={titulo}
      className={`p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer ${className}`}
    >
      {isClaro ? (
        <Moon className="w-4 h-4 text-sky-400" />
      ) : (
        <Sun className="w-4 h-4 text-amber-400" />
      )}
    </button>
  );
}
