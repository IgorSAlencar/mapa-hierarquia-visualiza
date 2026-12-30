import { useLayoutEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, CircleCheck, Loader2, MapPin, PencilLine } from 'lucide-react';
import { AgencyPicker } from '@/components/TeamSeatsDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import type { AuthUser } from '@/lib/authApi';
import { fetchOwnSeats, invalidateTeamSeatQueries, saveTeamSeat, type OwnSeat, type TeamAgency } from '@/lib/teamManagementApi';
import { useTutorial } from './TutorialContext';
import { TutorialStorageService } from './TutorialStorageService';
import { onboardingTutorial } from './tutorialRegistry';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function WelcomeMap() {
  return (
    <svg className="h-24 w-full" viewBox="0 0 480 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="480" height="100" fill="#eaf3ff" />
      <path d="M-8 24 54 6l18 44-80 24ZM332 8l44-16 14 40-46 17ZM410 116l-10-36 67-24 26 62Z" fill="#d6f2e9" />
      <path d="M68 110C154 36 67 44 202 -10M298 120Q298 74 395 54T502 0" fill="none" stroke="#c3e6ff" strokeWidth="13" />
      <g fill="none" stroke="white">
        <path d="M-10 80 240 -6M4 -12l39 121M49 -10l40 120M120 -15l42 139M290 -20l45 132M369 -20l42 131M422 -10l40 131M320 11 430 -26M337 114l157-55M-20 27 109 -8" strokeWidth="4" />
        <path d="M-18 39 117 88 453 -8M171 -8l37 118M275 -5l51 69 165 30" strokeWidth="7" />
      </g>
      <path d="M144 59 180 48Q187 46 190 53L198 71Q201 77 207 75L240 65" fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 6" />
      <circle cx="144" cy="59" r="6" fill="white" stroke="#2563eb" strokeWidth="3" />
      <ellipse cx="240" cy="67" rx="15" ry="5" fill="#2563eb" opacity=".18" />
      <path d="M240 67Q219 47 219 36a21 21 0 1 1 42 0Q261 47 240 67Z" fill="#2563eb" stroke="white" strokeWidth="3" />
      <circle cx="240" cy="36" r="7.5" fill="white" />
    </svg>
  );
}

function SeatForm({ seat, agencies, name, onConfirm, onReload }: {
  seat: OwnSeat;
  agencies: TeamAgency[];
  name: string;
  onConfirm: () => void;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const current = agencies.find(agency => Number(agency.code) === Number(seat.code));
  const [editing, setEditing] = useState(!current);
  const [choice, setChoice] = useState<TeamAgency>();
  const save = useMutation({
    mutationFn: (agency: TeamAgency) => saveTeamSeat(seat.id, agency.code, seat.code),
    onSuccess: () => invalidateTeamSeatQueries(client),
  });
  const changed = choice && choice.code !== current?.code;
  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left">
        <div className="flex items-center gap-3">
          <MapPin className="h-5 w-5 shrink-0 text-blue-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">Sua sede atual</p>
            <p className="mt-0.5 break-words text-sm font-semibold">
              {seat.code ? [seat.code, seat.name || current?.name].filter(Boolean).join(' · ') : 'Nenhuma sede cadastrada'}
            </p>
          </div>
          {current && (
            <button type="button" className="flex items-center gap-1 rounded text-xs font-semibold text-blue-700 hover:underline"
              aria-expanded={editing} disabled={save.isPending} onClick={() => {
                if (save.isError) return onReload();
                setEditing(!editing);
                setChoice(undefined);
              }}>
              {!editing && <PencilLine size={14} aria-hidden />}
              {editing ? 'Cancelar' : 'Alterar sede'}
            </button>
          )}
        </div>
        <div className="welcome-seat-expansion" data-expanded={editing} aria-hidden={!editing}>
          <div className="min-h-0 overflow-clip [overflow-clip-margin:3px]">
            <div className="welcome-agency pt-3">
              <p className="mb-2 text-xs text-slate-600">
                {!current && seat.code && 'A agência cadastrada está indisponível. '}Selecione sua agência sede.
              </p>
              <AgencyPicker welcome agencies={agencies} name={name} selected={choice} disabled={!editing || save.isPending}
                onChoose={agency => { setChoice(agency); save.reset(); }} />
            </div>
          </div>
        </div>
      </div>
      {save.isError && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {save.error.message} <button className="underline" onClick={onReload}>Recarregar sedes</button>
        </p>
      )}
      <Button className="mt-5 w-full rounded-xl bg-blue-600 font-semibold hover:bg-blue-700"
        disabled={save.isPending || (editing && !choice)}
        onClick={() => changed ? save.mutate(choice, { onSuccess: onConfirm }) : onConfirm()}>
        {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
        {save.isPending ? 'Salvando…' : changed ? 'Salvar e confirmar sede' : 'Confirmar sede'}
      </Button>
    </>
  );
}

function ConfirmSeats({ user, index, onStep }: {
  user: AuthUser;
  index: number;
  onStep: (next: number | null) => void;
}) {
  const { logout } = useAuth();
  const query = useQuery({
    queryKey: ['own-seats', user.funcional, user.role],
    queryFn: ({ signal }) => fetchOwnSeats(signal),
    retry: 1, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const reload = () => { onStep(0); void query.refetch(); };
  if (query.isFetching) return <p role="status" className="text-sm text-slate-600">Consultando sua sede…</p>;
  const seat = query.data?.seats[index];
  if (query.isError || !seat || !query.data?.agencies.length) {
    return (
      <>
        <p role="alert" className="text-sm text-red-700">
          {query.isError ? query.error.message : 'Não encontramos um vínculo ativo com agências disponíveis. Verifique seu cadastro com a administração.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" onClick={() => void logout()}>Sair</Button>
          <Button onClick={reload}>Tentar novamente</Button>
        </div>
      </>
    );
  }
  const count = query.data.seats.length;
  return (
    <>
      {count > 1 && <p className="mb-2 text-sm font-medium" role="status">Sede {index + 1} de {count} · Região {seat.regionKey}</p>}
      <SeatForm key={seat.id} seat={seat} agencies={query.data.agencies} name={user.nome} onReload={reload}
        onConfirm={() => onStep(index + 1 === count ? null : index + 1)} />
    </>
  );
}

export function WelcomeDialog({ user }: { user: AuthUser }) {
  const { startTutorial } = useTutorial();
  const account = `${user.funcional}:${user.role}`;
  const requiresSeat = !user.isAdmin && ['supervisor', 'coordenador', 'gerente_area'].includes(user.role);
  const [open, setOpen] = useState(() => !TutorialStorageService.hasSeenWelcome(account, requiresSeat, onboardingTutorial.id));
  const [seatIndex, setSeatIndex] = useState<number | null>(requiresSeat ? 0 : null);
  const pending = seatIndex !== null;
  const card = useRef<HTMLDivElement>(null);
  const step = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number | null>(null);
  const leaving = useRef(false);

  const changeStep = (next: number | null) => {
    if (next === seatIndex) return;
    previousHeight.current = step.current?.getBoundingClientRect().height ?? null;
    setSeatIndex(next);
  };

  useLayoutEffect(() => {
    const content = step.current;
    const from = previousHeight.current;
    previousHeight.current = null;
    if (!content || from === null || reducedMotion()) return;
    const animation = content.animate([
      { height: `${from}px`, opacity: 0, transform: 'translateY(6px)', overflow: 'clip' },
      { height: `${content.getBoundingClientRect().height}px`, opacity: 1, transform: 'translateY(0)', overflow: 'clip' },
    ], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    return () => animation.cancel();
  }, [seatIndex]);

  const finish = async (tutorial: boolean) => {
    if (pending || leaving.current) return;
    leaving.current = true;
    const element = card.current;
    if (tutorial && element && !reducedMotion()) {
      const exit = element.animate([
        { opacity: 1, scale: 1 },
        { opacity: 0, scale: 0.94 },
      ], { duration: 210, easing: 'ease-in', fill: 'forwards' });
      await exit.finished.catch(() => {});
      if (card.current !== element) return;
    }
    TutorialStorageService.markWelcomeSeen(account);
    setOpen(false);
    if (tutorial) void startTutorial(onboardingTutorial.id, { restart: true });
  };
  if (!open) return null;
  return (
    <Dialog.Root open onOpenChange={next => { if (!next) finish(false); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[var(--tutorial-overlay-z)] bg-[var(--tutorial-overlay-fill)]" />
        <Dialog.Content ref={card} className="fixed left-1/2 top-1/2 z-[var(--tutorial-card-z)] max-h-[94dvh] w-[min(480px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-white text-center text-slate-900 shadow-2xl outline-none"
          onOpenAutoFocus={event => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onPointerDownOutside={event => event.preventDefault()}
          onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
          onCloseAutoFocus={event => event.preventDefault()}>
          <WelcomeMap />
          <div className="px-5 pb-6 pt-5 sm:px-8 sm:pb-8">
            <Dialog.Title className="text-xl font-bold tracking-tight sm:text-2xl">Bem-vindo ao Mapa Comercial</Dialog.Title>
            <Dialog.Description className="mb-5 mt-2 text-sm leading-relaxed text-slate-600">
              Encontre agências e lojas na sua região, planeje visitas e acompanhe os resultados da sua equipe.
            </Dialog.Description>
            <div ref={step}>
              {pending ? <ConfirmSeats user={user} index={seatIndex} onStep={changeStep} /> : (
                <>
                  {requiresSeat && <p role="status" className="mb-4 flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700">
                    <CircleCheck size={16} aria-hidden /> Sede confirmada
                  </p>}
                  <div className="flex flex-col-reverse gap-3 sm:flex-row">
                    <Button variant="outline" className="rounded-xl font-semibold sm:flex-1" onClick={() => finish(false)}>Ir para o mapa</Button>
                    <Button className="rounded-xl bg-blue-600 font-semibold hover:bg-blue-700 sm:flex-1" onClick={() => finish(true)}>
                      <BookOpen aria-hidden /> Iniciar tutorial
                    </Button>
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-slate-500">
                    O tutorial leva cerca de {onboardingTutorial.estimatedMinutes} minutos. Você também pode iniciá-lo depois pelo ícone de livro no topo do mapa.
                  </p>
                </>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
