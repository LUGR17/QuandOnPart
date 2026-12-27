import { Capacitor } from '@capacitor/core';
import { createRepository } from '../data';
import type { QuandOnPartRepository } from '../data/repository';
import {
  addDays,
  formatDateFr,
  formatPeriodCompactFr,
  formatPeriodFr,
  listDates,
  parseIsoDate,
  todayIso,
} from '../domain/dates';
import {
  averageScoreColor,
  calculateTopPeriods,
  groupDayAverages,
  type DayAverage,
  validateGroupInput,
} from '../domain/scoring';
import {
  AVAILABILITY_LEVELS,
  type AvailabilityLevel,
  type Group,
  type GroupSummary,
  type Membership,
  type Participant,
  type PeriodResult,
} from '../domain/types';
import { createAdsService, type AdsService } from '../services/ads';
import {
  androidAppDeepLink,
  configuredPlayStoreUrl,
  detectInvitePlatform,
  normalizeGroupCode,
  type InvitePlatform,
} from '../services/invite';
import { copyGroupCode, copyText, groupInviteText, shareGroupCode } from '../services/share';
import {
  parseThemePreference,
  readThemePreference,
  setThemePreference,
  type ThemePreference,
} from '../services/theme';

type Route = 'home' | 'create' | 'invite' | 'join' | 'group';
type GroupTab = 'participants' | 'availability' | 'results';

interface AppState {
  route: Route;
  summaries: GroupSummary[];
  currentGroup?: Group;
  membership?: Membership;
  pendingJoinGroup?: Group;
  joinCode?: string;
  inviteError?: string;
  installHelpDismissed: boolean;
  themePreference: ThemePreference;
  selectedParticipantId?: string;
  selectedLevel: AvailabilityLevel;
  activeTab: GroupTab;
  bonusUnlockedGroups: Set<string>;
  loading: boolean;
  error?: string;
  toast?: string;
  groupNotice?: string;
  saveStatus?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function levelLabel(level?: AvailabilityLevel): string {
  return AVAILABILITY_LEVELS.find((item) => item.value === level)?.label ?? 'Non renseigné';
}

function levelShortLabel(level?: AvailabilityLevel): string {
  return AVAILABILITY_LEVELS.find((item) => item.value === level)?.shortLabel ?? 'Non rens.';
}

function answeredCount(group: Group, participantId: string): number {
  const participant = group.participants.find((item) => item.id === participantId);
  if (!participant) return 0;
  return listDates(group.startDate, group.endDate).filter((date) => participant.availability[date]).length;
}

function completionPercent(group: Group): number {
  const total = group.participants.length * listDates(group.startDate, group.endDate).length;
  if (!total) return 0;
  const answered = group.participants.reduce(
    (sum, participant) => sum + answeredCount(group, participant.id),
    0,
  );
  return Math.round((answered / total) * 100);
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const INSTALL_HELP_DISMISSED_KEY = 'quandonpart:ios-install-help-dismissed';

function currentInvitePlatform(): InvitePlatform {
  return detectInvitePlatform({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    native: Capacitor.isNativePlatform(),
  });
}

function isIosWebNotInstalled(): boolean {
  if (currentInvitePlatform() !== 'ios') return false;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone;
}

function readInstallHelpDismissed(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_HELP_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function calendarMonthsHtml(dates: string[], participant: Participant): string {
  const months = new Map<string, string[]>();
  for (const date of dates) {
    const month = date.slice(0, 7);
    const monthDates = months.get(month) ?? [];
    monthDates.push(date);
    months.set(month, monthDates);
  }

  return [...months.entries()]
    .map(([month, monthDates]) => {
      const firstDate = monthDates[0];
      const lastDate = monthDates[monthDates.length - 1];
      // getUTCDay(): dimanche = 0. On convertit en semaine française lundi-dimanche.
      const leadingBlanks = (parseIsoDate(firstDate).getUTCDay() + 6) % 7;
      const trailingBlanks = (7 - ((leadingBlanks + monthDates.length) % 7)) % 7;
      const monthLabel = new Intl.DateTimeFormat('fr-FR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(parseIsoDate(`${month}-01`));

      return `
        <section class="calendar-month" aria-label="${escapeHtml(monthLabel)}">
          <h3>${escapeHtml(monthLabel)}</h3>
          <div class="calendar-weekdays" aria-hidden="true">
            ${WEEKDAY_LABELS.map((label) => `<span>${label}</span>`).join('')}
          </div>
          <div class="calendar-grid">
            ${Array.from({ length: leadingBlanks }, () => '<span class="day-placeholder" aria-hidden="true"></span>').join('')}
            ${monthDates
              .map((date) => {
                const level = participant.availability[date];
                const weekday = parseIsoDate(date).getUTCDay();
                const weekendClass = weekday === 0 || weekday === 6 ? ' is-weekend' : '';
                return `
                  <button class="day-cell ${level ? `level-${level}` : 'level-empty'}${weekendClass}"
                    data-date="${date}" type="button"
                    aria-label="${formatDateFr(date)} : ${levelLabel(level)}"
                    aria-pressed="${level ? 'true' : 'false'}">
                    <strong>${Number(date.slice(8, 10))}</strong>
                  </button>`;
              })
              .join('')}
            ${Array.from({ length: trailingBlanks }, () => '<span class="day-placeholder" aria-hidden="true"></span>').join('')}
          </div>
          <span class="sr-only">Période affichée du ${formatDateFr(firstDate)} au ${formatDateFr(lastDate)}.</span>
        </section>`;
    })
    .join('');
}

export class QuandOnPartApp {
  private readonly repository: QuandOnPartRepository = createRepository();
  private readonly ads: AdsService = createAdsService();
  private saveTimer?: number;
  private painting = false;
  private availabilityEditedThisSession = false;
  private calendarPointer?: {
    id: number;
    startX: number;
    startY: number;
    date: string;
    element: HTMLElement;
    scrolling: boolean;
  };

  private state: AppState = {
    route: 'home',
    summaries: [],
    selectedLevel: 'sure',
    activeTab: 'participants',
    bonusUnlockedGroups: new Set(),
    installHelpDismissed: readInstallHelpDismissed(),
    themePreference: readThemePreference(),
    loading: true,
  };

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    window.addEventListener('pointerup', () => {
      this.painting = false;
    });

    try {
      this.state.summaries = await this.repository.listMyGroups();
      const inviteCode = normalizeGroupCode(
        new URLSearchParams(window.location.search).get('code'),
      );
      if (inviteCode) {
        this.state.joinCode = inviteCode;
        this.state.route = Capacitor.isNativePlatform() ? 'join' : 'invite';
        try {
          const group = await this.repository.getGroupByCode(inviteCode);
          if (!group) throw new Error('Aucun groupe ne correspond à ce code.');
          const membership = await this.repository.getMembership(group.code);
          if (membership) {
            const summary = await this.repository.joinGroup({ code: group.code });
            this.openSummary(summary);
          } else {
            // Lien d'invitation : on prépare le parcours Rejoindre sans
            // rejoindre automatiquement sous une identité inventée.
            this.state.pendingJoinGroup = group;
          }
        } catch (error) {
          this.state.pendingJoinGroup = undefined;
          this.state.inviteError =
            error instanceof Error
              ? error.message
              : 'Ce lien de groupe est invalide. Vérifie le code reçu.';
        }
      }
      const hashCode =
        !inviteCode &&
        normalizeGroupCode(window.location.hash.match(/^#\/groupe\/([A-Z0-9]+)$/i)?.[1]);
      if (hashCode) {
        this.state.joinCode = hashCode;
        try {
          const group = await this.repository.getGroupByCode(hashCode);
          if (!group) throw new Error('Aucun groupe ne correspond à ce code.');
          const membership = await this.repository.getMembership(group.code);
          if (membership) {
            const summary = await this.repository.joinGroup({ code: group.code });
            this.openSummary(summary);
          } else {
            this.state.pendingJoinGroup = group;
            this.state.route = 'join';
          }
        } catch (error) {
          this.state.pendingJoinGroup = undefined;
          this.state.route = 'join';
          this.state.error =
            error instanceof Error
              ? error.message
              : 'Ce lien de groupe est invalide. Vérifie le code reçu.';
        }
      }
    } catch (error) {
      this.state.error = this.errorMessage(error);
    } finally {
      this.state.loading = false;
      this.render();
      // Consentement UMP puis préchargement de l'interstitiel rare, sans
      // bloquer l'app si le réseau publicitaire ne répond pas.
      void this.ads.initialize();
    }
  }

  private cleanInviteQuery(): void {
    if (!window.location.search) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('code');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  goHome(): void {
    this.cleanInviteQuery();
    this.state.route = 'home';
    this.state.currentGroup = undefined;
    this.state.membership = undefined;
    this.state.pendingJoinGroup = undefined;
    this.state.inviteError = undefined;
    this.state.groupNotice = undefined;
    this.state.error = undefined;
    window.location.hash = '';
    void this.refreshSummaries();
    this.render();
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Une erreur inattendue est survenue.';
  }

  private async refreshSummaries(): Promise<void> {
    try {
      this.state.summaries = await this.repository.listMyGroups();
    } catch (error) {
      this.state.error = this.errorMessage(error);
    }
  }

  private showToast(message: string): void {
    this.state.toast = message;
    this.render();
    window.setTimeout(() => {
      if (this.state.toast === message) {
        this.state.toast = undefined;
        this.render();
      }
    }, 3200);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.state.loading = true;
    this.state.error = undefined;
    this.render();
    try {
      await action();
    } catch (error) {
      this.state.error = this.errorMessage(error);
    } finally {
      this.state.loading = false;
      this.render();
    }
  }

  private openSummary(summary: GroupSummary): void {
    this.state.currentGroup = summary.group;
    this.state.membership = summary.membership;
    this.state.selectedParticipantId =
      summary.participant?.id ?? summary.group.participants[0]?.id;
    this.state.activeTab = 'participants';
    this.state.pendingJoinGroup = undefined;
    this.state.inviteError = undefined;
    this.state.groupNotice = undefined;
    this.state.route = 'group';
    this.cleanInviteQuery();
    window.location.hash = `/groupe/${summary.group.code}`;
  }

  private header(): string {
    return `
      <header class="app-header">
        <button class="brand" data-action="home" type="button" aria-label="Retour à l’accueil">
          <span class="brand-mark" aria-hidden="true">Q</span>
          <span>QuandOnPart</span>
        </button>
        <div class="header-actions">
          <label class="theme-picker">
            <span aria-hidden="true">◐</span>
            <span class="sr-only">Thème d’affichage</span>
            <select id="theme-preference" aria-label="Thème d’affichage">
              <option value="auto" ${this.state.themePreference === 'auto' ? 'selected' : ''}>Auto</option>
              <option value="light" ${this.state.themePreference === 'light' ? 'selected' : ''}>Clair</option>
              <option value="dark" ${this.state.themePreference === 'dark' ? 'selected' : ''}>Sombre</option>
            </select>
          </label>
          <span class="mode-badge">${this.repository.mode === 'local' ? 'Mode local' : 'Synchronisé'}</span>
        </div>
      </header>`;
  }

  private adsFooter(): string {
    if (!this.ads.configured) return '';
    return `
      <footer class="ads-footer">
        <span>${this.ads.mode === 'test' ? 'Publicités de test Google' : 'Publicité'}</span>
        <button class="ads-privacy-button" data-action="ads-privacy" type="button">
          Confidentialité des publicités
        </button>
      </footer>`;
  }

  private iosInstallHelp(): string {
    if (this.state.installHelpDismissed || !isIosWebNotInstalled()) return '';
    return `
        <section class="info-card install-help" aria-label="Installer QuandOnPart sur iPhone">
          <h2>Installer sur ton iPhone</h2>
          <p>Dans Safari, touche <strong>Partager</strong>, puis <strong>« Sur l’écran d’accueil »</strong>. QuandOnPart s’ouvrira ensuite comme une application, avec les mêmes groupes que sur Android.</p>
          <button class="button" data-action="dismiss-install-help" type="button">J’ai compris</button>
        </section>`;
  }

  private homeView(): string {
    const groups = this.state.summaries.length
      ? this.state.summaries
          .map(({ group, participant }) => {
            const best = calculateTopPeriods(group, 1);
            const bestScore = Math.max(
              0,
              ...Array.from(best.values()).map((results) => results[0]?.score ?? 0),
            );
            return `
              <article class="group-card">
                <div>
                  <h3>${escapeHtml(group.title)}</h3>
                  <p>${formatPeriodFr(group.startDate, group.endDate)} · ${group.minDays} à ${group.maxDays} jours</p>
                  <p>${group.participants.length} participant(s)${participant ? ` · Tu participes comme ${escapeHtml(participant.firstName)}` : ''}</p>
                </div>
                <div class="group-card-score">
                  <strong>${bestScore ? `${bestScore}/100` : '—'}</strong>
                  <span>meilleur score</span>
                </div>
                <button class="button button-dark" data-action="open-group" data-code="${group.code}" type="button">Ouvrir</button>
              </article>`;
          })
          .join('')
      : `<div class="empty-state">
           <h3>Aucun groupe pour le moment</h3>
           <p>Crée ton premier groupe ou rejoins celui qu’on t’a envoyé avec son code.</p>
         </div>`;

    return `
      <main class="page">
        <section class="hero">
          <p class="eyebrow">Vacances · sorties · week-ends</p>
          <h1>Trouvez enfin une date qui convient au groupe.</h1>
          <p>Chacun indique ses disponibilités, QuandOnPart propose les meilleures périodes.</p>
        </section>

        <section class="home-actions" aria-label="Actions principales">
          <button class="button button-primary button-large" data-action="show-create" type="button">Créer un groupe</button>
          <button class="button button-large" data-action="show-join" type="button">Rejoindre un groupe</button>
        </section>

        ${this.iosInstallHelp()}

        <section class="section">
          <div class="section-heading">
            <h2>Mes groupes</h2>
            <span>${this.state.summaries.length}</span>
          </div>
          <div class="group-list">${groups}</div>
        </section>

        <section class="info-card">
          <h2>Tester l’exemple</h2>
          <p>Utilise le code <strong class="inline-code">EXEMPLE</strong> pour découvrir les résultats avec six participants.</p>
          <button class="button" data-action="open-example" type="button">Ouvrir l’exemple</button>
        </section>

        <p class="privacy-note">
          Aucun compte : seul ton prénom est demandé. Cet appareil est reconnu par un identifiant anonyme
          pour retrouver tes groupes et éviter les doublons.
          ${
            Capacitor.isNativePlatform()
              ? '<a href="https://quandonpart.fly.dev/privacy" target="_blank" rel="noopener">Politique de confidentialité</a> · <a href="mailto:quandonpart.support@gmail.com">Nous contacter</a>'
              : '<a href="/comment-ca-marche">Comment ça marche</a> · <a href="/guides">Guides</a> · <a href="/faq">FAQ</a> · <a href="/a-propos">À propos</a> · <a href="/privacy">Politique de confidentialité</a> · <a href="mailto:quandonpart.support@gmail.com">Nous contacter</a>'
          }
        </p>
        ${this.adsFooter()}
      </main>`;
  }

  private createView(): string {
    const start = addDays(todayIso(), 14);
    const end = addDays(todayIso(), 44);
    return `
      <main class="page narrow-page">
        <button class="back-button" data-action="home" type="button">← Accueil</button>
        <section class="panel">
          <p class="eyebrow">Nouveau groupe</p>
          <h1>Créer un groupe</h1>
          <form id="create-group-form" class="form">
            <label>
              Titre
              <input name="title" required maxlength="80" placeholder="Ex. Vacances entre amis" autocomplete="off" />
            </label>
            <label>
              Ton prénom
              <input name="creatorFirstName" required maxlength="40" placeholder="Ex. Lucas" autocomplete="given-name" />
            </label>
            <div class="form-grid">
              <label>
                À partir du
                <input name="startDate" type="date" required value="${start}" />
              </label>
              <label>
                Jusqu’au
                <input name="endDate" type="date" required value="${end}" />
              </label>
            </div>
            <div class="form-grid">
              <label>
                Durée minimale (jours)
                <input name="minDays" type="number" min="1" max="370" required value="4" inputmode="numeric" />
              </label>
              <label>
                Durée maximale (jours)
                <input name="maxDays" type="number" min="1" max="370" required value="7" inputmode="numeric" />
              </label>
            </div>
            <button class="button button-primary button-large" type="submit">Créer et obtenir le code</button>
          </form>
        </section>
      </main>`;
  }

  private inviteView(): string {
    const group = this.state.pendingJoinGroup;
    const code = this.state.joinCode ?? '';
    const platform = currentInvitePlatform();
    const playStoreUrl = configuredPlayStoreUrl(import.meta.env.VITE_PLAY_STORE_URL);

    if (!group) {
      return `
        <main class="page narrow-page">
          <button class="back-button" data-action="home" type="button">← Accueil</button>
          <section class="panel invite-panel">
            <p class="eyebrow">Invitation QuandOnPart</p>
            <h1>Ce lien ne permet pas de rejoindre un groupe</h1>
            <p class="invite-error" role="alert">${escapeHtml(this.state.inviteError ?? 'Aucun groupe ne correspond à ce code.')}</p>
            <p>Vérifie le code reçu, ou demande un nouveau lien à la personne qui t’a invité.</p>
            <form id="join-group-form" class="form">
              <label>
                Code du groupe
                <input class="code-input" name="code" required maxlength="12" placeholder="EXEMPLE" autocomplete="off" autocapitalize="characters" value="${escapeHtml(code)}" />
              </label>
              <button class="button button-primary button-large" type="submit">Chercher le groupe</button>
            </form>
          </section>
        </main>`;
    }

    const androidChoices =
      platform === 'android'
        ? `
          <div class="invite-choices" aria-label="Choisir comment rejoindre le groupe">
            ${
              playStoreUrl
                ? `<a class="button button-primary button-large invite-primary" href="${escapeHtml(playStoreUrl)}" target="_blank" rel="noopener">Télécharger l’application Android</a>
                   <a class="button button-large" href="${escapeHtml(androidAppDeepLink(group.code))}">Ouvrir l’application Android</a>`
                : `<a class="button button-primary button-large invite-primary" href="${escapeHtml(androidAppDeepLink(group.code))}">Ouvrir l’application Android</a>
                   <p class="hint invite-note">L’application Android arrive bientôt sur Google Play. Si elle n’est pas encore installée sur ton téléphone, continue simplement sur le site : tu rejoindras le même groupe.</p>`
            }
            <button class="button button-large" data-action="continue-web-invite" type="button">Continuer sur le site</button>
          </div>`
        : `
          <div class="invite-choices" aria-label="Choisir comment rejoindre le groupe">
            <button class="button button-primary button-large invite-primary" data-action="continue-web-invite" type="button">Continuer sur le site</button>
            ${
              platform === 'ios'
                ? '<p class="hint invite-note">Sur iPhone, QuandOnPart fonctionne directement dans Safari, avec les mêmes groupes que sur Android.</p>'
                : ''
            }
          </div>`;

    return `
      <main class="page narrow-page">
        <button class="back-button" data-action="home" type="button">← Accueil</button>
        <section class="panel invite-panel">
          <p class="eyebrow">Invitation QuandOnPart</p>
          <h1>Rejoins « ${escapeHtml(group.title)} »</h1>
          <p>${formatPeriodFr(group.startDate, group.endDate)} · ${group.minDays} à ${group.maxDays} jours · ${group.participants.length} participant(s)</p>
          <p class="invite-code">Code du groupe <strong>${escapeHtml(group.code)}</strong></p>
          ${androidChoices}
        </section>
        ${platform === 'ios' ? this.iosInstallHelp() : ''}
      </main>`;
  }

  private joinView(): string {
    const pending = this.state.pendingJoinGroup;
    const pendingHtml = pending
      ? `
        <section class="panel join-choice">
          <p class="eyebrow">Groupe trouvé</p>
          <h2>${escapeHtml(pending.title)}</h2>
          <p>${formatPeriodFr(pending.startDate, pending.endDate)} · ${pending.minDays} à ${pending.maxDays} jours</p>
          <h3>Qui es-tu dans ce groupe ?</h3>
          <div class="participant-choice-list">
            ${pending.participants
              .map(
                (participant) => `
                  <button class="button participant-choice" data-action="join-as" data-participant-id="${participant.id}" type="button">
                    ${escapeHtml(participant.firstName)}
                  </button>`,
              )
              .join('')}
          </div>
          <form id="join-new-participant-form" class="inline-form">
            <label>
              Ou ajoute ton prénom
              <input name="firstName" required maxlength="40" placeholder="Ton prénom" autocomplete="given-name" />
            </label>
            <button class="button button-primary" type="submit">Rejoindre</button>
          </form>
        </section>`
      : '';

    return `
      <main class="page narrow-page">
        <button class="back-button" data-action="home" type="button">← Accueil</button>
        <section class="panel">
          <p class="eyebrow">Code reçu</p>
          <h1>Rejoindre un groupe</h1>
          <form id="join-group-form" class="form">
            <label>
              Code du groupe
              <input class="code-input" name="code" required maxlength="12" placeholder="EXEMPLE" autocomplete="off" autocapitalize="characters" value="${escapeHtml(this.state.joinCode ?? '')}" />
            </label>
            <button class="button button-primary button-large" type="submit">Chercher le groupe</button>
          </form>
        </section>
        ${pendingHtml}
        ${this.iosInstallHelp()}
      </main>`;
  }

  private groupView(group: Group): string {
    const completion = completionPercent(group);
    return `
      <main class="page">
        <div class="group-topbar">
          <button class="back-button" data-action="home" type="button">← Mes groupes</button>
          ${this.state.groupNotice ? `<span class="group-notice" role="status">${escapeHtml(this.state.groupNotice)}</span>` : ''}
        </div>
        <section class="group-hero panel">
          <div>
            <p class="eyebrow">${formatPeriodFr(group.startDate, group.endDate)}</p>
            <h1>${escapeHtml(group.title)}</h1>
            <p>${group.minDays} à ${group.maxDays} jours · ${group.participants.length} participant(s) · ${completion}% des disponibilités renseignées</p>
          </div>
          <div class="share-box">
            <span>Code du groupe</span>
            <strong class="group-code" tabindex="0">${group.code}</strong>
            <div class="share-actions">
              <button class="button button-dark" data-action="copy-code" type="button">Copier le code</button>
              <button class="button" data-action="share-code" type="button">Partager</button>
            </div>
          </div>
        </section>

        <nav class="tabs" aria-label="Sections du groupe">
          ${(
            [
              ['participants', 'Participants'],
              ['availability', 'Disponibilités'],
              ['results', 'Résultats'],
            ] as Array<[GroupTab, string]>
          )
            .map(
              ([tab, label]) => `
                <button class="tab ${this.state.activeTab === tab ? 'is-active' : ''}"
                  data-action="set-tab" data-tab="${tab}" type="button">${label}</button>`,
            )
            .join('')}
        </nav>

        ${this.state.activeTab === 'participants' ? this.participantsView(group) : ''}
        ${this.state.activeTab === 'availability' ? this.availabilityView(group) : ''}
        ${this.state.activeTab === 'results' ? this.resultsView(group) : ''}
        ${this.adsFooter()}
      </main>`;
  }

  private participantsView(group: Group): string {
    const totalDays = listDates(group.startDate, group.endDate).length;
    const myParticipantId = this.state.membership?.participantId;
    const creator =
      group.participants.find((participant) => participant.id === group.creatorParticipantId) ??
      group.participants.find((participant) => participant.isCreator);
    const iAmCreator = Boolean(myParticipantId) && myParticipantId === creator?.id;
    const participants = group.participants.length
      ? group.participants
          .map((participant) => {
            const answered = answeredCount(group, participant.id);
            const isMe = this.state.membership?.participantId === participant.id;
            return `
              <article class="participant-card">
                <div class="avatar" aria-hidden="true">${escapeHtml(participant.firstName.slice(0, 1).toUpperCase())}</div>
                <div class="participant-main">
                  <h3>${escapeHtml(participant.firstName)} ${participant.id === creator?.id ? '<span class="creator-badge">Créateur</span>' : ''} ${isMe ? '<span class="me-badge">Moi sur cet appareil</span>' : ''}</h3>
                  <p>${answered}/${totalDays} jours renseignés</p>
                  <div class="progress" aria-hidden="true"><span style="width:${totalDays ? (answered / totalDays) * 100 : 0}%"></span></div>
                </div>
                <div class="participant-actions">
                  <button class="button button-small" data-action="edit-availability" data-participant-id="${participant.id}" type="button">Disponibilités</button>
                  ${iAmCreator && !isMe ? `<button class="button button-small button-danger-outline" data-action="delete-participant" data-participant-id="${participant.id}" type="button">Retirer</button>` : ''}
                </div>
              </article>`;
          })
          .join('')
      : '<div class="empty-state"><h3>Aucun participant</h3><p>Ajoute le premier prénom ci-dessous.</p></div>';

    return `
      <section class="section">
        <div class="section-heading"><h2>Participants</h2><span>${group.participants.length}</span></div>
        <div class="participant-list">${participants}</div>
      </section>
      <section class="panel">
        <h2>Ajouter un participant</h2>
        <form id="add-participant-form" class="form">
          <label>
            Prénom
            <input name="firstName" required maxlength="40" placeholder="Prénom" autocomplete="off" />
          </label>
          <label class="checkbox-label">
            <input name="linkDevice" type="checkbox" ${this.state.membership ? '' : 'checked'} />
            C’est moi sur cet appareil
          </label>
          <button class="button button-primary" type="submit">Ajouter</button>
        </form>
      </section>
      ${this.manageGroupView(group, creator, iAmCreator)}`;
  }

  private manageGroupView(
    group: Group,
    creator: Participant | undefined,
    iAmCreator: boolean,
  ): string {
    if (!this.state.membership) {
      return `
        <section class="panel manage-panel">
          <h2>Gérer le groupe</h2>
          <p>Rejoins ce groupe avec ton prénom pour pouvoir le quitter. Seul son créateur${creator ? ` (${escapeHtml(creator.firstName)})` : ''} peut le modifier ou le supprimer.</p>
        </section>`;
    }

    const others = group.participants.filter(
      (participant) => participant.id !== this.state.membership?.participantId,
    );
    const leaveExplanation = !others.length
      ? 'Tu es seul dans ce groupe : quitter le supprimera définitivement, avec tes disponibilités.'
      : iAmCreator
        ? `Tu es le créateur : si tu quittes, ${escapeHtml(others[0].firstName)} deviendra créateur. Tes disponibilités seront supprimées.`
        : 'Tes disponibilités seront supprimées. Tu pourras rejoindre à nouveau le groupe avec son code, mais repartir de zéro.';

    const editHtml = iAmCreator
      ? `
        <form id="edit-group-form" class="form">
          <label>
            Titre
            <input name="title" required maxlength="80" value="${escapeHtml(group.title)}" autocomplete="off" />
          </label>
          <div class="form-grid">
            <label>
              À partir du
              <input name="startDate" type="date" required value="${group.startDate}" />
            </label>
            <label>
              Jusqu’au
              <input name="endDate" type="date" required value="${group.endDate}" />
            </label>
          </div>
          <div class="form-grid">
            <label>
              Durée minimale (jours)
              <input name="minDays" type="number" min="1" max="370" required value="${group.minDays}" inputmode="numeric" />
            </label>
            <label>
              Durée maximale (jours)
              <input name="maxDays" type="number" min="1" max="370" required value="${group.maxDays}" inputmode="numeric" />
            </label>
          </div>
          <p class="hint">Si tu réduis la fenêtre de dates, les disponibilités hors de la nouvelle fenêtre seront supprimées.</p>
          <button class="button button-primary" type="submit">Enregistrer les modifications</button>
        </form>`
      : `<p>Seul ${creator ? escapeHtml(creator.firstName) : 'le créateur'}, créateur du groupe, peut modifier le titre, les dates et les durées, retirer un participant ou supprimer le groupe.</p>`;

    return `
      <section class="panel manage-panel">
        <h2>Gérer le groupe</h2>
        ${editHtml}
        <div class="manage-actions">
          <div>
            <h3>Quitter le groupe</h3>
            <p>${leaveExplanation}</p>
          </div>
          <button class="button button-danger-outline" data-action="leave-group" type="button">Quitter le groupe</button>
        </div>
        ${
          iAmCreator
            ? `<div class="manage-actions manage-danger">
                 <div>
                   <h3>Supprimer le groupe</h3>
                   <p>Suppression définitive pour tout le monde, avec toutes les disponibilités.</p>
                 </div>
                 <button class="button button-danger" data-action="delete-group" type="button">Supprimer le groupe</button>
               </div>`
            : ''
        }
      </section>`;
  }

  private availabilityView(group: Group): string {
    if (!group.participants.length) {
      return `<section class="empty-state"><h2>Ajoute d’abord un participant</h2><p>Tu pourras ensuite peindre ses disponibilités jour par jour.</p></section>`;
    }

    const selected =
      group.participants.find((participant) => participant.id === this.state.selectedParticipantId) ??
      group.participants[0];
    this.state.selectedParticipantId = selected.id;
    const dates = listDates(group.startDate, group.endDate);

    return `
      <section class="panel availability-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Calendrier tactile</p>
            <h2>Disponibilités de ${escapeHtml(selected.firstName)}</h2>
          </div>
          <span class="save-status">${escapeHtml(this.state.saveStatus ?? 'Enregistrement automatique')}</span>
        </div>

        <div class="chip-row" aria-label="Choisir un participant">
          ${group.participants
            .map(
              (participant) => `
                <button class="chip ${participant.id === selected.id ? 'is-active' : ''}"
                  data-action="select-participant" data-participant-id="${participant.id}" type="button">
                  ${escapeHtml(participant.firstName)}
                </button>`,
            )
            .join('')}
        </div>

        <div class="calendar-toolbar">
          <div class="level-picker" aria-label="Niveau de certitude">
            ${AVAILABILITY_LEVELS.map(
              (level) => `
                <button class="level-button level-${level.value} ${this.state.selectedLevel === level.value ? 'is-active' : ''}"
                  data-action="select-level" data-level="${level.value}" type="button"
                  aria-pressed="${this.state.selectedLevel === level.value ? 'true' : 'false'}">
                  <span class="level-dot" aria-hidden="true"></span>
                  <span class="level-label-full">${level.label}</span>
                  <span class="level-label-short">${level.shortLabel}</span>
                </button>`,
            ).join('')}
          </div>

          <div class="availability-actions">
            <button class="button button-fill-sure" data-action="fill-sure" type="button">Tout mettre en Sûr</button>
            <button class="button" data-action="clear-availability" type="button">Tout effacer</button>
            <button class="button button-primary" data-action="show-results" type="button">Résultats</button>
          </div>

          <p class="hint">Touche un jour ou glisse horizontalement pour remplir. Glisse verticalement pour faire défiler.</p>
        </div>

        <div class="calendar-months" id="availability-calendar">
          ${calendarMonthsHtml(dates, selected)}
        </div>
      </section>`;
  }

  private periodDetails(result: PeriodResult): string {
    return `
      <div class="period-details">
        ${result.participantDetails
          .map(
            (detail) => `
              <details class="person-detail">
                <summary>
                  <span>${escapeHtml(detail.firstName)}</span>
                  <strong>${detail.score}/100</strong>
                </summary>
                <div class="detail-days">
                  ${detail.days
                    .map(
                      (day) => `
                        <span class="detail-day ${day.level ? `level-${day.level}` : 'level-empty'}"
                          title="${formatDateFr(day.date)} : ${levelLabel(day.level)}">
                          ${formatDateFr(day.date, { month: undefined })} · ${levelShortLabel(day.level)}
                        </span>`,
                    )
                    .join('')}
                </div>
              </details>`,
          )
          .join('')}
      </div>`;
  }

  private completeDetailCalendar(dayAverages: DayAverage[]): string {
    const months = new Map<string, DayAverage[]>();
    for (const day of dayAverages) {
      const month = day.date.slice(0, 7);
      const monthDays = months.get(month) ?? [];
      monthDays.push(day);
      months.set(month, monthDays);
    }

    const formatAverage = (score: number) =>
      Number.isInteger(score) ? String(score) : String(score).replace('.', ',');

    const monthsHtml = [...months.entries()]
      .map(([month, monthDays]) => {
        const leadingBlanks = (parseIsoDate(monthDays[0].date).getUTCDay() + 6) % 7;
        const trailingBlanks = (7 - ((leadingBlanks + monthDays.length) % 7)) % 7;
        const monthLabel = new Intl.DateTimeFormat('fr-FR', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(parseIsoDate(`${month}-01`));

        return `
          <section class="complete-calendar-month" aria-label="${escapeHtml(monthLabel)}">
            <h4>${escapeHtml(monthLabel)}</h4>
            <div class="complete-calendar-weekdays" aria-hidden="true">
              ${WEEKDAY_LABELS.map((label) => `<span>${label}</span>`).join('')}
            </div>
            <div class="complete-calendar-grid">
              ${Array.from({ length: leadingBlanks }, () => '<span class="complete-calendar-blank" aria-hidden="true"></span>').join('')}
              ${monthDays
                .map((day) => {
                  const color = averageScoreColor(day.score);
                  const label = `${formatDateFr(day.date, { year: 'numeric' })} : moyenne du groupe ${formatAverage(day.score)} sur 100`;
                  return `
                    <span class="complete-calendar-day" role="img"
                      style="background:${color.background};color:${color.foreground}"
                      title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
                      <strong aria-hidden="true">${Number(day.date.slice(8, 10))}</strong>
                      <small aria-hidden="true">${formatAverage(day.score)}</small>
                    </span>`;
                })
                .join('')}
              ${Array.from({ length: trailingBlanks }, () => '<span class="complete-calendar-blank" aria-hidden="true"></span>').join('')}
            </div>
          </section>`;
      })
      .join('');

    return `
      <div class="complete-calendar" aria-label="Calendrier en détail de toute la fenêtre du groupe">
        ${monthsHtml}
        <div class="complete-calendar-legend" aria-label="Légende : 0 en rouge, 100 en vert">
          <span>0</span>
          <span class="complete-calendar-gradient" aria-hidden="true"></span>
          <span>100</span>
        </div>
        <p class="complete-calendar-note">Moyenne du groupe chaque jour de la fenêtre complète.</p>
      </div>`;
  }

  private resultsView(group: Group): string {
    if (!group.participants.length) {
      return `<section class="empty-state"><h2>Pas encore de résultat</h2><p>Ajoute des participants et leurs disponibilités.</p></section>`;
    }

    const byDuration = calculateTopPeriods(group, 3);
    const sections = Array.from(byDuration.entries())
      .map(([duration, results]) => {
        if (!results.length) {
          return `<section class="panel"><h2>${duration} jours</h2><p>Aucune période possible.</p></section>`;
        }
        return `
          <section class="panel result-section">
            <div class="section-heading">
              <h2>${duration} jours</h2>
              <span>Top ${results.length}</span>
            </div>
            <div class="result-list">
              ${results
                .map(
                  (result, index) => `
                    <article class="result-card ${index === 0 ? 'is-best' : ''}">
                      <div class="result-rank">${index + 1}</div>
                      <div class="result-main">
                        <h3>${formatPeriodCompactFr(result.startDate, result.endDate)}</h3>
                        <p class="result-meta">${result.answeredCells}/${result.totalCells} réponses</p>
                        ${
                          index === 0
                            ? this.periodDetails(result)
                            : `<details class="alternative-detail"><summary>Détail par personne</summary>${this.periodDetails(result)}</details>`
                        }
                      </div>
                      <div class="result-score"><strong>${result.score}</strong><span>/100</span></div>
                    </article>`,
                )
                .join('')}
            </div>
          </section>`;
      })
      .join('');

    return `${sections}${this.bonusView(group)}`;
  }

  private bonusView(group: Group): string {
    const unlocked = this.state.bonusUnlockedGroups.has(group.id);
    if (!unlocked) {
      return `
        <section class="panel bonus-panel">
          <p class="eyebrow">Fonction bonus</p>
          <h2>Analyse détaillée</h2>
          <p>Vois le calendrier complet coloré selon la moyenne du groupe, les jours les plus favorables et les personnes à relancer.</p>
          <button class="button button-primary" data-action="unlock-bonus" type="button">
            ${this.ads.bonusRequiresAd ? 'Regarder une publicité' : 'Afficher l’analyse détaillée'}
          </button>
          ${
            this.ads.mode === 'test'
              ? '<p class="hint">Annonce de test officielle Google : aucun revenu pendant cette phase.</p>'
              : this.ads.bonusRequiresAd
                ? ''
                : '<p class="hint">Analyse accessible sans publicité pour le moment.</p>'
          }
        </section>`;
    }

    const dates = listDates(group.startDate, group.endDate);
    const dayScores = groupDayAverages(group);
    const bestDays = [...dayScores].sort((a, b) => b.score - a.score).slice(0, 5);
    const totalDays = dates.length;
    const toRelaunch = group.participants
      .map((participant) => ({
        firstName: participant.firstName,
        missing: totalDays - answeredCount(group, participant.id),
      }))
      .filter((item) => item.missing > 0)
      .sort((a, b) => b.missing - a.missing);

    return `
      <section class="panel bonus-panel">
        <p class="eyebrow">Analyse débloquée</p>
        <h2>Analyse détaillée</h2>
        <h3>Calendrier en détail</h3>
        ${this.completeDetailCalendar(dayScores)}
        <h3>Jours les plus favorables</h3>
        <div class="bonus-days">
          ${bestDays
            .map(
              (day) => `<span><strong>${formatDateFr(day.date)}</strong><small>${day.score}/100</small></span>`,
            )
            .join('')}
        </div>
        <h3>Personnes à relancer</h3>
        ${
          toRelaunch.length
            ? `<ul class="relaunch-list">${toRelaunch
                .map((item) => `<li>${escapeHtml(item.firstName)} — ${item.missing} jour(s) non renseigné(s)</li>`)
                .join('')}</ul>`
            : '<p>Tout le monde a renseigné toutes les dates.</p>'
        }
      </section>`;
  }

  private render(): void {
    const content =
      this.state.route === 'create'
        ? this.createView()
        : this.state.route === 'invite'
          ? this.inviteView()
          : this.state.route === 'join'
            ? this.joinView()
          : this.state.route === 'group' && this.state.currentGroup
            ? this.groupView(this.state.currentGroup)
            : this.homeView();

    this.root.innerHTML = `
      <div class="app-shell">
        ${this.header()}
        ${this.state.error ? `<div class="alert" role="alert">${escapeHtml(this.state.error)}</div>` : ''}
        ${content}
        ${this.state.loading ? '<div class="loading" role="status">Chargement…</div>' : ''}
        ${this.state.toast ? `<div class="toast" role="status">${escapeHtml(this.state.toast)}</div>` : ''}
      </div>`;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.querySelector<HTMLSelectElement>('#theme-preference')?.addEventListener('change', (event) => {
      const preference = parseThemePreference((event.currentTarget as HTMLSelectElement).value);
      this.state.themePreference = preference;
      setThemePreference(preference);
    });

    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((element) => {
      element.addEventListener('click', () => {
        void this.handleAction(element.dataset.action ?? '', element);
      });
    });

    this.root.querySelector<HTMLFormElement>('#create-group-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.handleCreateGroup(event.currentTarget as HTMLFormElement);
    });

    this.root.querySelector<HTMLFormElement>('#join-group-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.handleJoinSearch(event.currentTarget as HTMLFormElement);
    });

    this.root
      .querySelector<HTMLFormElement>('#join-new-participant-form')
      ?.addEventListener('submit', (event) => {
        event.preventDefault();
        void this.handleJoinNewParticipant(event.currentTarget as HTMLFormElement);
      });

    this.root.querySelector<HTMLFormElement>('#add-participant-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.handleAddParticipant(event.currentTarget as HTMLFormElement);
    });

    this.root.querySelector<HTMLFormElement>('#edit-group-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.handleEditGroup(event.currentTarget as HTMLFormElement);
    });

    const calendar = this.root.querySelector<HTMLElement>('#availability-calendar');
    if (calendar) {
      calendar.addEventListener('pointerdown', (event) => {
        const target = (event.target as HTMLElement).closest<HTMLElement>('.day-cell');
        if (!target?.dataset.date) return;

        this.calendarPointer = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          date: target.dataset.date,
          element: target,
          scrolling: false,
        };

        // À la souris, on peint immédiatement. Au tactile, on attend de savoir
        // si le geste est un appui, un glissement horizontal de remplissage ou
        // un défilement vertical de la page.
        if (event.pointerType === 'mouse') {
          event.preventDefault();
          this.painting = true;
          this.paintDate(target.dataset.date, target);
        }
      });

      calendar.addEventListener('pointermove', (event) => {
        const pointer = this.calendarPointer;
        if (!pointer || pointer.id !== event.pointerId || pointer.scrolling) return;

        const deltaX = event.clientX - pointer.startX;
        const deltaY = event.clientY - pointer.startY;
        const distance = Math.hypot(deltaX, deltaY);

        if (!this.painting) {
          if (distance < 8) return;
          if (Math.abs(deltaY) > Math.abs(deltaX) * 1.15) {
            pointer.scrolling = true;
            return;
          }
          this.painting = true;
          this.paintDate(pointer.date, pointer.element);
        }

        event.preventDefault();
        const element = document.elementFromPoint(event.clientX, event.clientY);
        const target = element?.closest<HTMLElement>('.day-cell');
        if (target?.dataset.date) this.paintDate(target.dataset.date, target);
      });

      const finishPointer = (event: PointerEvent, cancelled = false) => {
        const pointer = this.calendarPointer;
        if (!pointer || pointer.id !== event.pointerId) return;
        if (!cancelled && !this.painting && !pointer.scrolling) {
          this.paintDate(pointer.date, pointer.element);
        }
        this.painting = false;
        this.calendarPointer = undefined;
      };

      calendar.addEventListener('pointerup', (event) => finishPointer(event));
      calendar.addEventListener('pointercancel', (event) => finishPointer(event, true));
      calendar.addEventListener('click', (event) => {
        // Entrée/Espace au clavier produit un clic sans coordonnées de pointeur.
        if (event.detail !== 0) return;
        const target = (event.target as HTMLElement).closest<HTMLElement>('.day-cell');
        if (target?.dataset.date) this.paintDate(target.dataset.date, target);
      });
    }
  }

  private async handleAction(action: string, element: HTMLElement): Promise<void> {
    switch (action) {
      case 'home':
        this.goHome();
        break;
      case 'show-create':
        this.state.route = 'create';
        this.state.error = undefined;
        this.render();
        break;
      case 'dismiss-install-help':
        this.state.installHelpDismissed = true;
        try {
          window.localStorage.setItem(INSTALL_HELP_DISMISSED_KEY, '1');
        } catch {
          // Stockage indisponible : l'aide réapparaîtra, sans bloquer l'app.
        }
        this.render();
        break;
      case 'show-join':
        this.state.route = 'join';
        this.state.pendingJoinGroup = undefined;
        this.state.inviteError = undefined;
        this.state.joinCode = undefined;
        this.state.error = undefined;
        this.render();
        break;
      case 'continue-web-invite':
        this.state.route = 'join';
        this.state.error = undefined;
        this.render();
        break;
      case 'open-example':
        await this.openGroupByCode('EXEMPLE');
        break;
      case 'open-group':
        if (element.dataset.code) await this.openGroupByCode(element.dataset.code);
        break;
      case 'join-as':
        if (element.dataset.participantId) {
          await this.joinPendingGroup({ participantId: element.dataset.participantId });
        }
        break;
      case 'set-tab': {
        const tab = (element.dataset.tab as GroupTab) ?? 'participants';
        if (tab === 'results') await this.openResults();
        else {
          this.state.activeTab = tab;
          this.render();
        }
        break;
      }
      case 'edit-availability':
        this.state.selectedParticipantId = element.dataset.participantId;
        this.state.activeTab = 'availability';
        this.render();
        break;
      case 'select-participant':
        this.state.selectedParticipantId = element.dataset.participantId;
        this.render();
        break;
      case 'select-level':
        this.state.selectedLevel = (element.dataset.level as AvailabilityLevel) ?? 'sure';
        this.render();
        break;
      case 'show-results':
        await this.openResults();
        break;
      case 'fill-sure':
        this.replaceAvailability('sure');
        break;
      case 'clear-availability':
        this.replaceAvailability(undefined);
        break;
      case 'copy-code':
        await this.handleCopyCode();
        break;
      case 'share-code':
        await this.handleShareCode();
        break;
      case 'delete-participant':
        if (element.dataset.participantId) await this.handleDeleteParticipant(element.dataset.participantId);
        break;
      case 'leave-group':
        await this.handleLeaveGroup();
        break;
      case 'delete-group':
        await this.handleDeleteGroup();
        break;
      case 'unlock-bonus':
        await this.handleUnlockBonus();
        break;
      case 'ads-privacy': {
        const opened = await this.ads.showPrivacyOptions();
        if (!opened) this.showToast('Options de confidentialité indisponibles pour le moment.');
        break;
      }
      default:
        break;
    }
  }

  private async openGroupByCode(code: string): Promise<void> {
    await this.run(async () => {
      const group = await this.repository.getGroupByCode(code);
      if (!group) throw new Error('Aucun groupe ne correspond à ce code.');
      const membership = await this.repository.getMembership(group.code);
      if (membership) {
        const summary = await this.repository.joinGroup({ code: group.code });
        this.openSummary(summary);
      } else {
        this.state.currentGroup = undefined;
        this.state.membership = undefined;
        this.state.pendingJoinGroup = group;
        this.state.joinCode = group.code;
        this.state.inviteError = undefined;
        this.state.route = 'join';
      }
    });
  }

  private async handleCreateGroup(form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    const input = {
      title: String(data.get('title') ?? ''),
      creatorFirstName: String(data.get('creatorFirstName') ?? ''),
      startDate: String(data.get('startDate') ?? ''),
      endDate: String(data.get('endDate') ?? ''),
      minDays: Number(data.get('minDays')),
      maxDays: Number(data.get('maxDays')),
    };
    const errors = validateGroupInput(input);
    if (errors.length) {
      this.state.error = errors.join(' ');
      this.render();
      return;
    }

    await this.run(async () => {
      const summary = await this.repository.createGroup(input);
      await this.refreshSummaries();
      this.openSummary(summary);
      this.state.groupNotice = `Groupe créé. Code : ${summary.group.code}`;
    });
  }

  private async handleJoinSearch(form: HTMLFormElement): Promise<void> {
    const code = normalizeGroupCode(String(new FormData(form).get('code') ?? '')) ?? '';
    this.state.joinCode = code;
    this.state.route = 'join';
    this.state.inviteError = undefined;
    await this.run(async () => {
      const group = await this.repository.getGroupByCode(code);
      if (!group) throw new Error('Aucun groupe ne correspond à ce code.');
      const membership = await this.repository.getMembership(group.code);
      if (membership) {
        const summary = await this.repository.joinGroup({ code: group.code });
        this.openSummary(summary);
      } else {
        this.state.pendingJoinGroup = group;
      }
    });
  }

  private async handleJoinNewParticipant(form: HTMLFormElement): Promise<void> {
    const firstName = String(new FormData(form).get('firstName') ?? '').trim();
    await this.joinPendingGroup({ firstName });
  }

  private async joinPendingGroup(input: { participantId?: string; firstName?: string }): Promise<void> {
    const pending = this.state.pendingJoinGroup;
    if (!pending) return;
    await this.run(async () => {
      const summary = await this.repository.joinGroup({ code: pending.code, ...input });
      this.state.pendingJoinGroup = undefined;
      await this.refreshSummaries();
      this.openSummary(summary);
      this.state.activeTab = 'availability';
    });
  }

  private async handleAddParticipant(form: HTMLFormElement): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    const data = new FormData(form);
    const firstName = String(data.get('firstName') ?? '').trim();
    const linkDevice = data.get('linkDevice') === 'on';

    await this.run(async () => {
      this.state.currentGroup = await this.repository.addParticipant(group.code, firstName, linkDevice);
      this.state.membership = await this.repository.getMembership(group.code);
      const added = this.state.currentGroup.participants.at(-1);
      this.state.selectedParticipantId = added?.id;
      await this.refreshSummaries();
      this.showToast(`${firstName} a été ajouté au groupe.`);
    });
  }

  private paintDate(date: string, element: HTMLElement): void {
    const group = this.state.currentGroup;
    const participant = group?.participants.find((item) => item.id === this.state.selectedParticipantId);
    if (!group || !participant) return;

    if (participant.availability[date] !== this.state.selectedLevel) {
      this.availabilityEditedThisSession = true;
    }
    participant.availability[date] = this.state.selectedLevel;
    const weekday = parseIsoDate(date).getUTCDay();
    const weekendClass = weekday === 0 || weekday === 6 ? ' is-weekend' : '';
    element.className = `day-cell level-${this.state.selectedLevel}${weekendClass}`;
    element.setAttribute('aria-label', `${formatDateFr(date)} : ${levelLabel(this.state.selectedLevel)}`);
    element.setAttribute('aria-pressed', 'true');
    this.scheduleAvailabilitySave();
  }

  private replaceAvailability(level?: AvailabilityLevel): void {
    const group = this.state.currentGroup;
    const participant = group?.participants.find((item) => item.id === this.state.selectedParticipantId);
    if (!group || !participant) return;

    const nextAvailability = level
      ? Object.fromEntries(listDates(group.startDate, group.endDate).map((date) => [date, level]))
      : {};
    const changed =
      JSON.stringify(participant.availability) !== JSON.stringify(nextAvailability);
    participant.availability = nextAvailability;
    if (changed) this.availabilityEditedThisSession = true;
    this.scheduleAvailabilitySave(true);
    this.render();
  }

  private scheduleAvailabilitySave(immediate = false): void {
    const group = this.state.currentGroup;
    const participant = group?.participants.find((item) => item.id === this.state.selectedParticipantId);
    if (!group || !participant) return;

    this.state.saveStatus = 'Enregistrement…';
    const status = this.root.querySelector('.save-status');
    if (status) status.textContent = this.state.saveStatus;

    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    const save = async () => {
      try {
        const updated = await this.repository.saveAvailability(
          group.code,
          participant.id,
          { ...participant.availability },
        );
        // Conserver les dernières touches locales si l'utilisateur a continué
        // à peindre pendant l'enregistrement.
        const latestAvailability = { ...participant.availability };
        this.state.currentGroup = updated;
        const updatedParticipant = updated.participants.find((item) => item.id === participant.id);
        if (updatedParticipant) updatedParticipant.availability = latestAvailability;
        this.state.saveStatus = 'Enregistré';
        const currentStatus = this.root.querySelector('.save-status');
        if (currentStatus) currentStatus.textContent = this.state.saveStatus;
        await this.refreshSummaries();
      } catch (error) {
        this.state.error = this.errorMessage(error);
        this.render();
      }
    };

    if (immediate) void save();
    else this.saveTimer = window.setTimeout(() => void save(), 350);
  }

  private async openResults(): Promise<void> {
    // Déclencheur unique de l'interstitiel rare : premier passage aux
    // résultats après modification des disponibilités, plafonné côté
    // service à un affichage par jour et jamais après une récompensée
    // dans la même session. Si aucune pub n'est prête, on continue
    // immédiatement sans attente.
    await this.ads.maybeShowInterstitialAfterAvailabilityEdit(
      this.availabilityEditedThisSession,
    );
    this.state.activeTab = 'results';
    this.render();
  }

  private async handleCopyCode(): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    const result = await copyGroupCode(group.code);
    if (result === 'copied') {
      this.showToast('Code copié !');
    } else {
      const codeElement = this.root.querySelector<HTMLElement>('.group-code');
      codeElement?.focus();
      const selection = window.getSelection();
      if (codeElement && selection) {
        const range = document.createRange();
        range.selectNodeContents(codeElement);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      this.showToast('Copie bloquée : le code est sélectionné, copie-le manuellement.');
    }
  }

  private async handleShareCode(): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    const shared = await shareGroupCode(group.title, group.code);
    if (!shared) {
      const result = await copyText(groupInviteText(group.title, group.code));
      this.showToast(
        result === 'copied'
          ? 'Lien d’invitation copié !'
          : 'Copie bloquée : partage le code manuellement.',
      );
    }
  }

  private async handleEditGroup(form: HTMLFormElement): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    const data = new FormData(form);
    const input = {
      title: String(data.get('title') ?? ''),
      startDate: String(data.get('startDate') ?? ''),
      endDate: String(data.get('endDate') ?? ''),
      minDays: Number(data.get('minDays')),
      maxDays: Number(data.get('maxDays')),
    };
    const errors = validateGroupInput(input);
    if (errors.length) {
      this.state.error = errors.join(' ');
      this.render();
      return;
    }

    await this.run(async () => {
      this.state.currentGroup = await this.repository.updateGroup(group.code, input);
      this.state.membership = await this.repository.getMembership(group.code);
      await this.refreshSummaries();
      this.showToast('Groupe modifié.');
    });
  }

  private async handleDeleteParticipant(participantId: string): Promise<void> {
    const group = this.state.currentGroup;
    const participant = group?.participants.find((item) => item.id === participantId);
    if (!group || !participant) return;
    if (
      !window.confirm(
        `Retirer ${participant.firstName} du groupe ? Ses disponibilités seront supprimées.`,
      )
    ) {
      return;
    }

    await this.run(async () => {
      this.state.currentGroup = await this.repository.deleteParticipant(group.code, participantId);
      this.state.membership = await this.repository.getMembership(group.code);
      this.state.selectedParticipantId = this.state.currentGroup.participants[0]?.id;
      await this.refreshSummaries();
      this.showToast(`${participant.firstName} a été retiré du groupe.`);
    });
  }

  private async handleLeaveGroup(): Promise<void> {
    const group = this.state.currentGroup;
    const membership = this.state.membership;
    if (!group || !membership) return;
    const others = group.participants.filter((item) => item.id !== membership.participantId);
    const iAmCreator = membership.participantId === group.creatorParticipantId;

    let message: string;
    if (!others.length) {
      message = `Tu es seul dans « ${group.title} ». Quitter supprimera définitivement le groupe et tes disponibilités. Continuer ?`;
    } else if (iAmCreator) {
      message = `Quitter « ${group.title} » ? Tes disponibilités seront supprimées et ${others[0].firstName} deviendra le nouveau créateur du groupe.`;
    } else {
      message = `Quitter « ${group.title} » ? Tes disponibilités seront définitivement supprimées.`;
    }
    if (!window.confirm(message)) return;

    await this.run(async () => {
      const result = await this.repository.leaveGroup(group.code);
      await this.refreshSummaries();
      this.state.currentGroup = undefined;
      this.state.membership = undefined;
      this.state.route = 'home';
      window.location.hash = '';
      this.state.groupNotice = undefined;
      this.showToast(
        result.groupDeleted
          ? 'Tu as quitté le groupe, qui a été supprimé car tu étais seul.'
          : result.creatorTransferred
            ? `Tu as quitté le groupe. ${result.newCreatorFirstName ?? 'Un autre participant'} est le nouveau créateur.`
            : `Tu as quitté « ${group.title} ».`,
      );
    });
  }

  private async handleDeleteGroup(): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    if (
      !window.confirm(
        `Supprimer définitivement « ${group.title} » pour tout le monde ? Toutes les disponibilités seront perdues.`,
      )
    ) {
      return;
    }

    await this.run(async () => {
      await this.repository.deleteGroup(group.code);
      await this.refreshSummaries();
      this.state.currentGroup = undefined;
      this.state.membership = undefined;
      this.state.route = 'home';
      window.location.hash = '';
      this.state.groupNotice = undefined;
      this.showToast('Groupe supprimé.');
    });
  }

  private async handleUnlockBonus(): Promise<void> {
    const group = this.state.currentGroup;
    if (!group) return;
    await this.run(async () => {
      const rewarded = await this.ads.showRewardedBonus();
      if (rewarded) {
        this.state.bonusUnlockedGroups.add(group.id);
      } else {
        this.showToast('Publicité non terminée : analyse bonus non débloquée.');
      }
    });
  }
}
