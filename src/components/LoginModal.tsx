import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Lock,
  UserCheck,
  Smartphone,
  Send,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Globe,
  Upload,
  FileSpreadsheet,
} from 'lucide-react';
import { AuthUser } from '../types';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser | null;
  onLoginSuccess: (user: AuthUser, token: string, sessionVersion?: number) => void;
  onLogout: (allDevices?: boolean) => void;
  onImportExcel?: () => void;
  onExportExcel?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onLogout,
  onImportExcel,
  onExportExcel,
}) => {
  const [authMethod, setAuthMethod] = useState<'whatsapp' | 'master_key'>('whatsapp');
  
  // WhatsApp states
  const [step, setStep] = useState<'username' | 'code'>('username');
  const [username, setUsername] = useState('admin');
  const [codeDigits, setCodeDigits] = useState(['', '', '', '', '', '']);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [targetPhone, setTargetPhone] = useState('+54 9 2954 870047');
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);

  // Master Key states
  const [masterKey, setMasterKey] = useState('');
  const [showMasterKey, setShowMasterKey] = useState(false);

  // Feedback states
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Reset states on open
  useEffect(() => {
    if (isOpen) {
      if (!currentUser) {
        setStep('username');
        setUsername('admin');
        setCodeDigits(['', '', '', '', '', '']);
        setMasterKey('');
        setErrorMsg(null);
        setSuccessMsg(null);
      }
    }
  }, [isOpen, currentUser]);

  // Countdown timer for resending code
  useEffect(() => {
    let timer: any;
    if (authMethod === 'whatsapp' && step === 'code' && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            setCanResend(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [authMethod, step, countdown]);

  if (!isOpen) return null;

  // Step 1: Send WhatsApp Code to 2954970047
  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setErrorMsg('Por favor ingresa un nombre de usuario.');
      return;
    }

    if (cleanUser !== 'admin') {
      setErrorMsg('Usuario incorrecto. El acceso administrativo está reservado para el usuario "admin".');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/send-whatsapp-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Error al enviar código de WhatsApp.');
        setIsLoading(false);
        return;
      }

      setWhatsappUrl(data.whatsappUrl);
      setTargetPhone(data.formattedPhone || '+54 9 2954 870047');
      setSuccessMsg(`Código generado y enviado a WhatsApp (${data.formattedPhone || '2954870047'})`);
      setStep('code');
      setCountdown(60);
      setCanResend(false);
      setCodeDigits(['', '', '', '', '', '']);

      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 150);
    } catch (err: any) {
      setErrorMsg('No se pudo conectar con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  // Step 2: Verify WhatsApp Code
  const handleVerifyCode = async (codeToVerify?: string) => {
    const fullCode = codeToVerify || codeDigits.join('');
    if (fullCode.length !== 6) {
      setErrorMsg('Por favor ingresa el código completo de 6 dígitos.');
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          code: fullCode,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Código incorrecto o expirado.');
        setIsLoading(false);
        return;
      }

      setSuccessMsg('¡Acceso concedido! Iniciando sesión como Administrador...');
      setTimeout(() => {
        onLoginSuccess(data.user, data.token, data.sessionVersion);
        onClose();
      }, 400);
    } catch (err: any) {
      setErrorMsg('Error al verificar el código con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  // Master Key Login
  const handleMasterKeyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanKey = masterKey.trim();
    if (!cleanKey) {
      setErrorMsg('Por favor ingresa la Clave Maestra.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/master-key-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ masterKey: cleanKey }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Clave Maestra incorrecta.');
        setIsLoading(false);
        return;
      }

      setSuccessMsg('¡Acceso concedido mediante Clave Maestra!');
      setTimeout(() => {
        onLoginSuccess(data.user, data.token, data.sessionVersion);
        onClose();
      }, 400);
    } catch (err: any) {
      setErrorMsg('Error al verificar la Clave Maestra con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDigitChange = (index: number, val: string) => {
    const cleanVal = val.replace(/\D/g, '');
    
    if (cleanVal.length > 1) {
      const newDigits = [...codeDigits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = cleanVal[i] || '';
      }
      setCodeDigits(newDigits);
      if (cleanVal.length >= 6) {
        handleVerifyCode(cleanVal.substring(0, 6));
      } else {
        const nextIdx = Math.min(cleanVal.length, 5);
        inputRefs.current[nextIdx]?.focus();
      }
      return;
    }

    const newDigits = [...codeDigits];
    newDigits[index] = cleanVal;
    setCodeDigits(newDigits);

    if (cleanVal && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (cleanVal && index === 5) {
      const completeCode = newDigits.join('');
      if (completeCode.length === 6) {
        handleVerifyCode(completeCode);
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !codeDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-md max-h-[94dvh] bg-[#18181a] border border-[#333338] shadow-2xl text-[#f7f6f2] flex flex-col overflow-hidden">
        
        {/* Header Ribbon */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 bg-[#111113] border-b border-[#28282c] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#facc15] text-[#111111] flex items-center justify-center font-bold shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-wide uppercase text-[#f7f6f2] truncate">
                {currentUser ? 'Perfil de Administrador' : 'Acceso al Sistema COTTA'}
              </h2>
              <p className="text-[11px] text-[#999999] truncate">
                Autenticación OTP WhatsApp / Clave Maestra
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#888888] hover:text-[#f7f6f2] hover:bg-[#222222] transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {currentUser ? (
            /* Already logged in state */
            <div className="space-y-4 text-center py-2">
              <div className="w-16 h-16 bg-[#2e7d32]/20 border border-[#2e7d32] text-[#22c55e] flex items-center justify-center mx-auto">
                <UserCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#f7f6f2]">Sesión Activa: {currentUser.username}</h3>
                <p className="text-xs text-[#aaaaaa] mt-1">
                  Rol: <span className="text-[#facc15] font-semibold">{currentUser.role}</span>
                </p>
                <p className="text-xs text-[#777777] font-mono mt-0.5">
                  Teléfono Vinculado: {currentUser.phone}
                </p>
              </div>

              <div className="p-3 bg-[#202024] border border-[#33333a] text-left text-xs text-[#cccccc] space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[#f7f6f2]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#22c55e]" />
                  <span>Permisos de Administrador Activos</span>
                </div>
                <p className="text-[11px] text-[#888888]">
                  • La aplicación permanecerá desbloqueada hasta que cierres sesión.
                </p>
                <p className="text-[11px] text-[#888888]">
                  • El botón de cierre global invalidará todas las sesiones abiertas en cualquier dispositivo.
                </p>
              </div>

              {/* Excel operations inside Operator Profile */}
              <div className="p-3 bg-[#18181b] border border-[#2e2e34] text-left space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#aaaaaa] flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Gestión de Archivos Excel</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {onImportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onImportExcel();
                      }}
                      className="py-2.5 px-3 bg-[#26262c] hover:bg-[#32323a] text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-[#3a3a44] transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#c084fc]" />
                      <span>Importar Excel</span>
                    </button>
                  )}
                  {onExportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onExportExcel();
                      }}
                      className="py-2.5 px-3 bg-[#26262c] hover:bg-[#32323a] text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-[#3a3a44] transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Exportar Excel</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 bg-[#2a2a2e] hover:bg-[#35353a] text-[#f7f6f2] text-xs font-semibold cursor-pointer border border-[#44444a] transition-colors"
                >
                  Continuar en la Aplicación
                </button>
                
                <button
                  type="button"
                  id="btn-global-logout"
                  onClick={() => {
                    onLogout(true);
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
                >
                  <Globe className="w-4 h-4" />
                  <span>Cerrar Sesión en TODOS los Dispositivos</span>
                </button>
              </div>
            </div>
          ) : (
            /* Not logged in: Tabbed method selection */
            <div className="space-y-4">
              {/* Method Switcher */}
              <div className="grid grid-cols-2 p-1 bg-[#121214] border border-[#2a2a30] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('whatsapp');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2.5 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    authMethod === 'whatsapp'
                      ? 'bg-emerald-500 text-[#052e16] font-bold shadow-xs'
                      : 'text-[#888888] hover:text-[#f7f6f2]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Código WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod('master_key');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-2.5 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    authMethod === 'master_key'
                      ? 'bg-[#facc15] text-[#111111] font-bold shadow-xs'
                      : 'text-[#888888] hover:text-[#f7f6f2]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Clave Maestra</span>
                </button>
              </div>

              {authMethod === 'whatsapp' ? (
                step === 'username' ? (
                  /* Step 1: Input username and request WhatsApp code */
                  <form onSubmit={handleSendCode} className="space-y-4">
                    <div className="p-3 bg-[#202024] border border-[#33333a] flex items-start gap-2.5">
                      <Smartphone className="w-4 h-4 text-[#22c55e] flex-shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1">
                        <p className="font-semibold text-[#f7f6f2]">
                          Validación de Acceso por WhatsApp
                        </p>
                        <p className="text-[11px] text-[#aaaaaa]">
                          Al ingresar el usuario <strong className="text-[#facc15]">admin</strong>, se enviará un código de verificación de 6 dígitos al número oficial <strong className="text-white font-mono">2954870047</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-[#cccccc] uppercase tracking-wider">
                        Usuario del Sistema
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          id="admin-login-username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="admin"
                          autoFocus
                          className="w-full px-3 py-2.5 bg-[#111113] border border-[#44444a] text-base sm:text-sm text-[#f7f6f2] focus:border-[#facc15] focus:outline-none transition-colors font-mono"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 bg-[#25252b] text-[#888888] text-[10px] font-mono border border-[#3a3a40]">
                          admin
                        </span>
                      </div>
                    </div>

                    {/* Target Phone info indicator */}
                    <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 bg-[#141b14] border border-[#1e3d20] text-[#86efac]">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        <span>WhatsApp de destino:</span>
                      </span>
                      <span className="font-mono font-bold">+54 9 2954 870047</span>
                    </div>

                    {errorMsg && (
                      <div className="p-2.5 bg-[#3b1212] border border-[#b91c1c] text-[#fca5a5] text-xs flex items-center gap-2 animate-in fade-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      id="btn-send-whatsapp-code"
                      disabled={isLoading}
                      className="w-full min-h-[44px] py-2.5 bg-emerald-500 hover:bg-emerald-600 text-[#052e16] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                    >
                      {isLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Generando código WhatsApp...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Enviar Código por WhatsApp (2954870047)</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  /* Step 2: Enter 6-digit Code received on WhatsApp */
                  <div className="space-y-4">
                    <div className="p-3 bg-[#112211] border border-[#2e7d32] text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Código generado con éxito</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#888888]">
                          {countdown > 0 ? `Expira en ${countdown}s` : 'Expirado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#cccccc]">
                        Ingresa el código de 6 dígitos enviado por WhatsApp al número <strong className="text-white font-mono">{targetPhone}</strong>:
                      </p>

                      {whatsappUrl && (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 mt-1 bg-emerald-500 hover:bg-emerald-600 text-[#052e16] text-[10px] font-bold tracking-wide transition-colors"
                        >
                          <span>Abrir mensaje en WhatsApp (2954870047)</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {/* 6-Digit PIN input boxes */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#cccccc] uppercase tracking-wider text-center">
                        Código de 6 dígitos
                      </label>
                      <div className="flex items-center justify-center gap-2">
                        {codeDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              inputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={digit}
                            onChange={(e) => handleDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleKeyDown(idx, e)}
                            className="w-10 h-12 text-center text-xl font-mono font-bold bg-[#111113] border border-[#44444a] text-[#facc15] focus:border-[#facc15] focus:outline-none transition-colors"
                          />
                        ))}
                      </div>
                    </div>

                    {errorMsg && (
                      <div className="p-2.5 bg-[#3b1212] border border-[#b91c1c] text-[#fca5a5] text-xs flex items-center gap-2 animate-in fade-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    {successMsg && !errorMsg && (
                      <div className="p-2.5 bg-[#143318] border border-emerald-500 text-[#86efac] text-xs flex items-center gap-2 animate-in fade-in">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        <span>{successMsg}</span>
                      </div>
                    )}

                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        id="btn-verify-login-code"
                        disabled={isLoading || codeDigits.join('').length < 6}
                        onClick={() => handleVerifyCode()}
                        className="w-full py-2.5 bg-[#facc15] hover:bg-[#eab308] text-[#111111] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                      >
                        {isLoading ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Verificando...</span>
                          </>
                        ) : (
                          <>
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Verificar e Ingresar como Admin</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center justify-between text-xs text-[#888888] pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setStep('username');
                            setErrorMsg(null);
                          }}
                          className="hover:text-[#f7f6f2] transition-colors cursor-pointer text-[11px]"
                        >
                          ← Cambiar usuario
                        </button>

                        <button
                          type="button"
                          disabled={!canResend || isLoading}
                          onClick={() => handleSendCode()}
                          className={`flex items-center gap-1 text-[11px] cursor-pointer ${
                            canResend ? 'text-[#22c55e] hover:underline' : 'text-[#666666] cursor-not-allowed'
                          }`}
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Reenviar código {countdown > 0 ? `(${countdown}s)` : ''}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              ) : (
                /* Master Key Method */
                <form onSubmit={handleMasterKeyLogin} className="space-y-4">
                  <div className="p-3 bg-[#241e12] border border-[#6d4d12] space-y-1 text-xs">
                    <div className="font-bold text-[#facc15] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#facc15]" />
                      <span>Modo Clave Maestra de Respaldo</span>
                    </div>
                    <p className="text-[11px] text-[#e4d8b8] leading-relaxed">
                      Acceso instantáneo para administración sin requerir código de WhatsApp.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#cccccc] uppercase tracking-wider">
                      Clave Maestra
                    </label>
                    <div className="relative">
                      <input
                        type={showMasterKey ? 'text' : 'password'}
                        id="modal-masterkey-input"
                        value={masterKey}
                        onChange={(e) => setMasterKey(e.target.value)}
                        placeholder="Ingresa la clave maestra..."
                        autoFocus
                        className="w-full pl-3 pr-11 py-2.5 bg-[#111113] border border-[#44444a] text-base sm:text-sm text-[#f7f6f2] font-mono focus:border-[#facc15] focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMasterKey(!showMasterKey)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#f7f6f2] cursor-pointer p-1"
                        title={showMasterKey ? 'Ocultar' : 'Mostrar'}
                      >
                        {showMasterKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="p-2.5 bg-[#3b1212] border border-[#b91c1c] text-[#fca5a5] text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {successMsg && !errorMsg && (
                    <div className="p-2.5 bg-[#143318] border border-emerald-500 text-[#86efac] text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    id="modal-masterkey-btn"
                    disabled={isLoading || !masterKey.trim()}
                    className="w-full min-h-[44px] py-2.5 bg-[#facc15] hover:bg-[#eab308] text-[#111111] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                  >
                    {isLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Validando...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ingresar con Clave Maestra</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-4 sm:px-5 py-2.5 pb-safe bg-[#111113] border-t border-[#28282c] text-[10px] text-[#777777] flex items-center justify-between shrink-0">
          <span>COTTA Neumáticos</span>
          <span className="flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#22c55e]" />
            <span>Encriptación OTP + Clave Maestra</span>
          </span>
        </div>
      </div>
    </div>
  );
};
