import React, { useState, useRef, useEffect } from 'react';
import { Lock, Clock, AlertCircle, ShieldCheck } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { AuthUser } from '../types';
import { CottaLogo } from './CottaLogo';

interface LockScreenProps {
  onLoginSuccess: (user: AuthUser, token: string, sessionVersion?: number) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onLoginSuccess }) => {
  const [pinDigits, setPinDigits] = useState(['', '', '', '', '', '']);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/setup-status')
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.needsInitialPinSetup) {
          setNeedsInitialSetup(true);
        }
      })
      .catch(() => {});

    const t = setTimeout(() => {
      try {
        inputRefs.current[0]?.focus();
      } catch {}
    }, 50);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const interval = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          setErrorMsg(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutSeconds]);

  const isLocked = lockoutSeconds > 0;

  const handleDigitChange = (index: number, val: string) => {
    if (isLocked) return;
    const cleanVal = val.replace(/\D/g, '').slice(-1);
    const newDigits = [...pinDigits];
    newDigits[index] = cleanVal;
    setPinDigits(newDigits);
    setErrorMsg(null);

    if (cleanVal && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (index === 5 && cleanVal) {
      const fullPin = newDigits.join('');
      if (fullPin.length === 6) {
        if (needsInitialSetup) {
          setupInitialPin(fullPin);
        } else {
          verifyPin(fullPin);
        }
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isLocked) return;
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (isLocked) return;
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pastedData) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < pastedData.length; i++) {
      newDigits[i] = pastedData[i];
    }
    setPinDigits(newDigits);
    setErrorMsg(null);

    if (pastedData.length === 6) {
      if (needsInitialSetup) {
        setupInitialPin(pastedData);
      } else {
        verifyPin(pastedData);
      }
    } else {
      inputRefs.current[Math.min(pastedData.length, 5)]?.focus();
    }
  };

  const setupInitialPin = async (pinToClaim?: string) => {
    const fullPin = pinToClaim || pinDigits.join('');
    if (!/^\d{6}$/.test(fullPin)) {
      setErrorMsg('Ingresá 6 dígitos para configurar tu PIN inicial.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/setup-initial-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: fullPin }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'No se pudo configurar el PIN inicial.');
        setIsLoading(false);
        return;
      }
      setNeedsInitialSetup(false);
      setTimeout(() => {
        onLoginSuccess(data.user, data.token, data.sessionVersion ? Number(data.sessionVersion) : undefined);
      }, 150);
    } catch {
      setErrorMsg('Error de conexión.');
      setIsLoading(false);
    }
  };

  const verifyPin = async (pinToVerify?: string) => {
    if (isLocked) return;
    const fullPin = pinToVerify || pinDigits.join('');
    if (fullPin.length !== 6) {
      setErrorMsg('Ingresá los 6 dígitos.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/auth/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: fullPin }),
      });

      const data = await res.json();

      if (res.status === 428 || data.needsInitialSetup) {
        setNeedsInitialSetup(true);
        setIsLoading(false);
        setErrorMsg('Creá un PIN inicial de 6 dígitos para proteger tu base de datos.');
        return;
      }

      if (res.status === 429 || data.locked) {
        const retrySec = data.retryAfterSeconds || 900;
        setLockoutSeconds(retrySec);
        setErrorMsg('Bloqueado temporalmente.');
        setIsLoading(false);
        setPinDigits(['', '', '', '', '', '']);
        return;
      }

      if (!res.ok || !data.success) {
        if (typeof data.remainingAttempts === 'number') {
          setRemainingAttempts(data.remainingAttempts);
        }
        setErrorMsg('PIN incorrecto.');
        setIsLoading(false);
        setPinDigits(['', '', '', '', '', '']);
        inputRefs.current[0]?.focus();
        return;
      }

      setRemainingAttempts(null);
      setTimeout(() => {
        onLoginSuccess(data.user, data.token, data.sessionVersion ? Number(data.sessionVersion) : undefined);
      }, 200);
    } catch {
      setErrorMsg('Error de conexión.');
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setErrorMsg(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/firebase-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'No se pudo iniciar sesión con Google.');
        setIsGoogleLoading(false);
        return;
      }
      onLoginSuccess(data.user, data.token, data.sessionVersion ? Number(data.sessionVersion) : undefined);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorMsg('No se pudo completar el acceso con Google.');
      }
      setIsGoogleLoading(false);
    }
  };

  const formatLockoutTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="min-h-[100dvh] bg-slate-100 flex items-center justify-center p-4 py-8 pb-safe overflow-y-auto font-sans select-none">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-lg p-6 sm:p-8 flex flex-col items-center space-y-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <CottaLogo size="md" variant="dark" showSubtitle={true} />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            {needsInitialSetup ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Creá una clave de 6 números</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-slate-400" />
                <span>Ingresá tu clave de 6 números</span>
              </>
            )}
          </div>
        </div>

        {needsInitialSetup && (
          <div className="w-full bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 leading-relaxed">
            Elegí una clave numérica de 6 dígitos para cuidar los datos del sistema.
          </div>
        )}

        {isLocked && (
          <div className="w-full p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-col items-center gap-1.5">
            <span className="font-bold">Muchos intentos seguidos. Probá de nuevo en:</span>
            <div className="text-2xl font-mono font-bold flex items-center gap-1.5 text-rose-800 tabular-nums">
              <Clock className="w-5 h-5" />
              <span>{formatLockoutTime(lockoutSeconds)}</span>
            </div>
          </div>
        )}

        <div className="space-y-4 w-full">
          <div className="flex justify-center gap-2">
            {pinDigits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => { inputRefs.current[index] = el; }}
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                disabled={isLoading || isLocked}
                aria-label={`Dígito ${index + 1} de 6`}
                className={`w-11 h-14 sm:w-12 sm:h-15 text-center text-2xl font-mono font-bold rounded-xl transition-all ${
                  isLocked
                    ? 'border border-rose-200 bg-rose-50/50 text-slate-400 cursor-not-allowed'
                    : digit
                    ? 'border-2 border-emerald-500 bg-emerald-50 text-slate-900 shadow-2xs'
                    : 'border border-slate-300 bg-slate-50 text-slate-900 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none'
                }`}
              />
            ))}
          </div>

          {errorMsg && !isLocked && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {remainingAttempts !== null && remainingAttempts > 0 && !isLocked && (
            <div className="text-xs font-semibold text-amber-700">
              Te quedan {remainingAttempts} {remainingAttempts === 1 ? 'intento' : 'intentos'}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => (needsInitialSetup ? setupInitialPin() : verifyPin())}
          disabled={isLoading || isLocked || pinDigits.some((d) => !d)}
          className={`w-full min-h-[50px] py-3 px-4 rounded-xl text-sm font-bold transition-all cursor-pointer ${
            isLoading || isLocked || pinDigits.some((d) => !d)
              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
          }`}
        >
          {isLoading
            ? 'Ingresando...'
            : needsInitialSetup
            ? 'Guardar clave e ingresar'
            : 'Entrar'}
        </button>

        <div className="w-full flex items-center gap-3">
          <div className="flex-1 h-px bg-slate-200" />
          <span className="text-xs font-medium text-slate-400">o también</span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isGoogleLoading || isLoading}
          className="w-full min-h-[48px] py-3 px-4 rounded-xl text-sm font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>{isGoogleLoading ? 'Conectando...' : 'Ingresar con Google'}</span>
        </button>
      </div>
    </div>
  );
};
