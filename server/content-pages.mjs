// Pages de contenu public (guides + à propos), servies côté serveur par
// server/index.mjs via le gabarit publicPageHtml. Textes originaux rédigés
// pour les visiteurs qui découvrent QuandOnPart, lisibles sans JavaScript.

const UPDATED = '<p><em>Dernière mise à jour : 26 décembre 2026.</em></p>';

function guide({ path, title, description, intro, sections, example, conclusion, related }) {
  const sommaire = sections
    .map((s, i) => `<li><a href="#section-${i + 1}">${s.heading}</a></li>`)
    .join('');
  const body = sections
    .map((s, i) => `<h2 id="section-${i + 1}">${s.heading}</h2>${s.html}`)
    .join('\n');
  const relatedLinks = related
    .map((r) => `<li><a href="${r.path}">${r.label}</a></li>`)
    .join('');
  return {
    path,
    title,
    description,
    structuredData: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: title,
      description,
      inLanguage: 'fr',
      dateModified: '2026-12-26',
      author: { '@type': 'Person', name: 'Lucas Grand' },
      publisher: { '@type': 'Organization', name: 'QuandOnPart' },
      mainEntityOfPage: `https://quandonpart.fly.dev${path}`,
    },
    body: `
<p><a href="/">QuandOnPart</a> · <a href="/guides">Guides</a></p>
<h1>${title}</h1>
${UPDATED}
<p class="lead">${intro}</p>
<h2>Sommaire</h2>
<ul>${sommaire}<li><a href="#exemple">Exemple concret</a></li></ul>
${body}
<h2 id="exemple">Exemple concret</h2>
${example}
<h2>En résumé</h2>
<p>${conclusion}</p>
<a class="cta" href="/">Créer ou rejoindre un groupe</a>
<h2>À lire aussi</h2>
<ul>${relatedLinks}</ul>`,
  };
}

export const GUIDE_PAGES = [
  guide({
    path: '/guides/organiser-vacances-entre-amis',
    title: 'Organiser des vacances entre amis : trouver une date qui convient à tout le monde',
    description:
      'Méthode pas à pas pour choisir les dates de vacances d’un groupe d’amis : fenêtre de dates, durée en fourchette, réponses de chacun et décision finale sans fil de messages interminable.',
    intro:
      'Le plus dur dans des vacances entre amis, ce n’est ni la destination ni le budget : c’est la date. Chacun a ses congés, ses contraintes de travail, un mariage ici, un examen là. Dans un fil de messages, les propositions se croisent, personne ne sait qui a répondu quoi, et au bout de trois semaines le projet s’essouffle. Voici une méthode simple pour trancher en quelques jours, avec un exemple complet.',
    sections: [
      {
        heading: 'Commencez par une fenêtre large, pas par une date',
        html: `<p>L’erreur classique consiste à proposer d’emblée « du 8 au 15 août » : ceux qui ne peuvent pas répondent non, et la discussion repart de zéro. Mieux vaut définir une <strong>fenêtre de dates possibles</strong> assez large, par exemple tout le mois d’août, voire de mi-juillet à fin août. Chacun indique ensuite ses disponibilités jour par jour dans cette fenêtre. Plus la fenêtre est large, plus le groupe a de chances de trouver un créneau commun — quitte à la resserrer ensuite si tout le monde est libre partout.</p>
<p>Dans QuandOnPart, c’est exactement le rôle des dates de début et de fin du groupe : elles délimitent la période à explorer, sans préjuger du résultat.</p>`,
      },
      {
        heading: 'Donnez une fourchette de durée plutôt qu’un nombre fixe',
        html: `<p>« On part une semaine » bloque souvent le groupe alors que cinq ou six jours conviendraient à tout le monde. Indiquez une <strong>fourchette</strong>, par exemple 4 à 7 jours. L’application calcule alors les meilleures périodes pour chaque durée : vous verrez peut-être qu’un séjour de 5 jours réunit tout le monde là où 7 jours excluent deux personnes. La décision devient un arbitrage éclairé entre durée et présence, au lieu d’un blocage.</p>`,
      },
      {
        heading: 'Laissez chacun répondre avec ses incertitudes',
        html: `<p>Tout le monde ne connaît pas ses congés trois mois à l’avance. Forcer un oui ou un non produit de fausses réponses : les prudents disent non partout, les optimistes disent oui partout. Les cinq niveaux de QuandOnPart — <strong>Sûr, Probable, Peut-être, Peu probable, Impossible</strong> — permettent de dire la vérité du moment : « début août c’est sûr, fin août ça dépend de mon planning ». Le score tient compte de ces nuances. Pour bien les utiliser, lisez notre guide sur les <a href="/guides/niveaux-de-certitude">niveaux de certitude</a>.</p>`,
      },
      {
        heading: 'Fixez une date limite de réponse et relancez une fois',
        html: `<p>Un groupe sans échéance traîne. Annoncez dès l’invitation : « répondez avant dimanche soir, on tranche lundi ». Le jour venu, regardez qui n’a pas encore rempli ses disponibilités et relancez ces personnes une seule fois, avec le lien du groupe. Dans QuandOnPart, le détail par personne des résultats montre qui a répondu ; les jours non remplis comptent comme indisponibles, donc une absence de réponse ne fausse pas le classement en faveur de quelqu’un.</p>`,
      },
      {
        heading: 'Tranchez avec le top 3, puis réservez vite',
        html: `<p>Pour chaque durée, QuandOnPart affiche le <strong>top 3 des périodes</strong> avec un score global et le détail par participant. Commencez par la durée la plus longue qui garde un bon score, vérifiez qui serait gêné, et proposez la période gagnante au groupe. Si quelqu’un émet une objection nouvelle, comparez avec la deuxième période plutôt que de tout recommencer. Une fois la date acceptée, réservez hébergement et transports rapidement : c’est l’engagement concret qui transforme le projet en vacances.</p>`,
      },
    ],
    example: `<p>Exemple fictif : six amis veulent partir entre le 20 juillet et le 31 août, pour 4 à 7 jours. Léa est sûre d’elle tout août mais impossible en juillet. Hugo attend la validation de ses congés : Probable du 10 au 24 août, Peu probable avant. Emma, en stage, n’est libre que du 16 au 30 août. Noah est Sûr partout sauf du 1<sup>er</sup> au 9 août. Jade est Probable en août, Impossible la dernière semaine. Sam est Sûr du 3 au 23 août.</p>
<p>Résultat : pour 7 jours, la meilleure période est du 16 au 22 août, avec cinq personnes sûres ou probables et Jade en Peut-être. Pour 5 jours, du 18 au 22 août réunit tout le monde au niveau Probable ou mieux. Le groupe choisit 6 jours du 16 au 21 août : personne n’est impossible, une seule personne reste incertaine, et elle confirme dès que son planning tombe. Sans cet outil, la discussion aurait probablement tourné autour des dates de Léa, les premières proposées, qui excluaient Emma.</p>`,
    conclusion:
      'Fenêtre large, durée en fourchette, réponses nuancées, échéance claire et décision sur le top 3 : c’est la combinaison qui fait aboutir un projet de vacances entre amis. Le reste — destination, logement, budget — devient facile une fois la date fixée.',
    related: [
      { path: '/guides/comprendre-les-resultats', label: 'Lire les résultats : scores, top 3 et analyse détaillée' },
      { path: '/comment-ca-marche', label: 'Comment fonctionne QuandOnPart' },
    ],
  }),
  guide({
    path: '/guides/week-end-en-groupe',
    title: 'Trouver un week-end commun quand tout le monde travaille',
    description:
      'Week-ends de travail, astreintes, gardes alternées : comment trouver un week-end qui convient à tout un groupe sans passer des semaines à comparer les agendas.',
    intro:
      'Un week-end entre amis semble simple à organiser, jusqu’au moment où l’on compare les agendas : l’une travaille un week-end sur deux, l’autre est d’astreinte, un troisième a ses enfants en garde alternée. Sur deux mois, il ne reste parfois qu’un ou deux week-ends vraiment communs. Encore faut-il les repérer. Voici comment procéder méthodiquement.',
    sections: [
      {
        heading: 'Balayez deux à trois mois, pas seulement le mois prochain',
        html: `<p>Si vous ne regardez que les quatre prochains week-ends, vous risquez de conclure qu’aucune date ne marche. Étendez la fenêtre à <strong>deux ou trois mois</strong> : les rotations de travail et de garde finissent presque toujours par laisser un créneau commun. Dans QuandOnPart, créez le groupe sur cette fenêtre avec une durée de 2 à 3 jours : le samedi-dimanche classique, mais aussi le vendredi soir au dimanche, ou un pont de trois jours si un jour férié s’en mêle.</p>`,
      },
      {
        heading: 'Distinguez le week-end impossible du week-end négociable',
        html: `<p>Travailler un samedi sur deux n’est pas toujours gravé dans le marbre : un échange de service est parfois possible, mais seulement si le jeu en vaut la chandelle. C’est là que les niveaux de certitude servent : <strong>Impossible</strong> pour les week-ends de garde ou d’astreinte non négociables, <strong>Peu probable</strong> pour ceux qu’un échange pourrait libérer, <strong>Probable</strong> pour les week-ends libres sauf imprévu. Le score fera ressortir d’abord les week-ends libres pour tous, puis ceux qui demanderaient un petit effort à une seule personne.</p>`,
      },
      {
        heading: 'Pensez en jours entiers, précisez ensuite',
        html: `<p>QuandOnPart raisonne en journées entières : c’est le bon niveau de précision pour choisir un week-end. Les questions d’horaires — arriver le vendredi soir ou le samedi matin, repartir le dimanche après le déjeuner — se règlent après, entre personnes déjà d’accord sur le week-end. Mélanger les deux niveaux dès le départ complique les réponses et retarde la décision.</p>`,
      },
      {
        heading: 'Acceptez parfois le meilleur compromis',
        html: `<p>Dans un groupe de huit, attendre le week-end parfait peut repousser la rencontre de six mois. Regardez le détail par personne des meilleures périodes : si un week-end réunit sept personnes sûres et une personne en Peut-être, c’est souvent le bon choix, quitte à ce que la huitième confirme plus tard ou rejoigne le groupe pour une journée. L’important est de décider en connaissance de cause, pas de viser un score de 100 à tout prix. Notre guide sur la <a href="/guides/comprendre-les-resultats">lecture des résultats</a> explique comment arbitrer.</p>`,
      },
      {
        heading: 'Bloquez la date dès qu’elle est choisie',
        html: `<p>Dès que le groupe valide un week-end, chacun le note dans son agenda et, si besoin, pose son jour de congé ou organise son échange de service. Un week-end « à peu près décidé » mais non bloqué se fait grignoter par les obligations. Si le groupe se réunit régulièrement, créez un nouveau groupe QuandOnPart pour la fois suivante dès la fin du week-end, pendant que tout le monde est motivé.</p>`,
      },
    ],
    example: `<p>Exemple fictif : cinq amis veulent un week-end entre début octobre et fin novembre. Karim travaille un week-end sur deux, les semaines impaires. Sophie a ses enfants un week-end sur deux, en alternance inverse de Karim — leurs week-ends libres ne coïncident presque jamais. Hugo est d’astreinte un week-end par mois. Léa et Noah sont libres presque partout.</p>
<p>En balayant neuf week-ends, QuandOnPart n’en trouve qu’un où personne n’est Impossible : celui du 14-15 novembre, où Sophie est sans ses enfants, Karim ne travaille pas, et Hugo est en Peu probable à cause d’une astreinte échangeable. Le groupe choisit ce week-end et Hugo organise son échange. Sans la vue d’ensemble, ils auraient testé les week-ends un par un dans la conversation et abandonné avant novembre.</p>
<p>Notez le rôle de la fenêtre longue : sur les quatre premiers week-ends, aucun ne convenait, et le groupe aurait conclu à tort que le projet était impossible. C’est seulement en regardant neuf week-ends que le créneau commun est apparu. Pour les groupes dont les membres ont des rotations — travail posté, gardes, astreintes, compétitions sportives — la fenêtre de deux à trois mois n’est pas un luxe, c’est la condition pour qu’une solution existe. Si malgré tout aucun week-end ne ressort, réduisez l’ambition : une soirée ou une journée plutôt qu’un week-end entier, ou deux sous-groupes qui se retrouvent séparément puis ensemble la fois suivante.</p>`,
    conclusion:
      'Fenêtre de deux à trois mois, niveaux de certitude honnêtes sur ce qui est négociable, et décision sur le meilleur compromis plutôt que sur la perfection : c’est ainsi qu’un groupe de travailleurs trouve son week-end commun.',
    related: [
      { path: '/guides/organiser-vacances-entre-amis', label: 'Organiser des vacances entre amis' },
      { path: '/faq', label: 'Questions fréquentes sur QuandOnPart' },
    ],
  }),
  guide({
    path: '/guides/niveaux-de-certitude',
    title: 'Sûr, Probable, Peut-être : indiquer ses disponibilités sans se bloquer',
    description:
      'Quand utiliser chaque niveau de certitude dans QuandOnPart, comment ils influencent le score des périodes, et les erreurs qui faussent les résultats d’un groupe.',
    intro:
      'La plupart des outils de sondage de dates demandent oui ou non. Or la vraie vie est entre les deux : congés pas encore validés, planning de travail inconnu, garde d’enfants à confirmer. QuandOnPart propose cinq niveaux de certitude pour chaque journée. Bien utilisés, ils donnent des résultats beaucoup plus justes. Voici comment choisir le bon niveau, et ce que chacun change au score.',
    sections: [
      {
        heading: 'Les cinq niveaux et quand les utiliser',
        html: `<p><strong>Sûr</strong> : vous savez que vous êtes libre et rien ne devrait changer — congés posés, week-end sans obligation. <strong>Probable</strong> : vous êtes libre en principe, un imprévu reste possible mais peu vraisemblable. <strong>Peut-être</strong> : c’est du cinquante-cinquante, par exemple des congés demandés mais non validés. <strong>Peu probable</strong> : vous êtes plutôt indisponible, mais un arrangement exceptionnel pourrait vous libérer. <strong>Impossible</strong> : c’est non, sans négociation possible — examen, mariage, astreinte ferme.</p>`,
      },
      {
        heading: 'Comment les niveaux influencent le score',
        html: `<p>Chaque niveau vaut un certain nombre de points, de 100 pour Sûr à 0 pour Impossible, avec des valeurs intermédiaires pour Probable, Peut-être et Peu probable. Le score d’une période est la moyenne des réponses de tous les participants sur tous les jours de la période. Une journée laissée vide compte comme 0, comme un Impossible, mais elle reste distinguée dans le détail par personne : on voit qui n’a pas encore répondu. Concrètement, passer un jour de Peut-être à Probable quand vos congés sont validés fait monter les périodes concernées dans le classement.</p>`,
      },
      {
        heading: 'L’erreur du « tout en Peut-être »',
        html: `<p>Par prudence, certains mettent Peut-être partout. Résultat : leurs réponses ne départagent rien, et le groupe choisit sans tenir compte de leurs vraies contraintes. Si vous êtes libre sauf catastrophe, c’est Probable. Si vous savez déjà que vous ne pourrez pas, c’est Impossible. Réservez Peut-être aux vraies incertitudes datées : « je saurai le 15 juin si mes congés sont acceptés ». Et quand l’information tombe, revenez mettre à jour vos disponibilités : les résultats se recalculent aussitôt.</p>`,
      },
      {
        heading: 'L’erreur inverse : tout en Sûr',
        html: `<p>À l’inverse, répondre Sûr partout pour « ne pas bloquer le groupe » est un mauvais service : la date choisie reposera sur une disponibilité fictive, et l’annulation tardive coûtera plus cher à tout le monde. Mieux vaut un Probable honnête. Le groupe préfère savoir qu’une date dépend d’une validation que découvrir le problème après les réservations.</p>`,
      },
      {
        heading: 'Mettre à jour plutôt que recommencer',
        html: `<p>Vos disponibilités ne sont pas figées : vous pouvez les modifier à tout moment dans le groupe, jour par jour ou en glissant le doigt sur le calendrier. C’est fait pour les situations qui évoluent : planning publié, congés validés, garde confirmée. Prévenez simplement le groupe quand un changement important fait basculer la meilleure période, surtout si des réservations sont en cours.</p>`,
      },
    ],
    example: `<p>Exemple fictif : pour des vacances en août, Nadia met Sûr du 1<sup>er</sup> au 15, Peut-être du 16 au 23 (congés en attente de validation), Impossible ensuite. Paul met Probable tout le mois. Inès met Impossible du 1<sup>er</sup> au 10, Sûr du 11 au 31. La meilleure semaine ressort du 11 au 17 août. Dix jours plus tard, les congés de Nadia sont validés : elle passe le 16-23 en Sûr, et la semaine du 16 au 22 devient la meilleure, car Paul y est Probable et Inès Sûr. Le groupe ajuste avant de réserver, sans avoir à relancer un sondage.</p>
<p>Cet exemple montre aussi pourquoi il vaut mieux répondre tôt avec des incertitudes que tard avec des certitudes : dès la première semaine, le groupe savait que le séjour se jouerait entre le 11 et le 23 août, et a pu surveiller les hébergements dans cette zone. Les réponses en Peut-être n’ont pas bloqué la préparation, elles ont simplement signalé où se situait le risque. Quand la validation est arrivée, une seule mise à jour a suffi à déplacer la semaine gagnante, sans rouvrir toute la discussion.</p>`,
    conclusion:
      'Répondez au plus près de ce que vous savez aujourd’hui, réservez Peut-être aux vraies incertitudes, et mettez à jour quand la situation se clarifie. C’est ce qui rend le classement des périodes fiable. Si vous hésitez entre deux niveaux, demandez-vous simplement : si le groupe choisissait cette date demain, est-ce que je viendrais ? Oui sans hésiter, c’est Sûr ou Probable ; oui si tout se passe bien, c’est Peut-être ; seulement en cas d’arrangement exceptionnel, c’est Peu probable ; non, c’est Impossible.',
    related: [
      { path: '/guides/comprendre-les-resultats', label: 'Lire les résultats : scores et top 3' },
      { path: '/guides/organiser-vacances-entre-amis', label: 'Organiser des vacances entre amis' },
    ],
  }),
  guide({
    path: '/guides/comprendre-les-resultats',
    title: 'Lire les résultats QuandOnPart : scores, top 3 et analyse détaillée',
    description:
      'Comment le score d’une période est calculé, ce que montre le top 3 pour chaque durée, et comment utiliser le calendrier en détail pour décider quand aucun créneau n’est parfait.',
    intro:
      'Une fois que tout le monde a rempli ses disponibilités, QuandOnPart classe les périodes possibles. Encore faut-il savoir lire ce classement : que vaut un score de 82, pourquoi le top 3 change selon la durée, et que faire quand aucune période n’atteint 100 ? Ce guide explique la mécanique et, surtout, comment décider.',
    sections: [
      {
        heading: 'Le score : une moyenne, pas un verdict',
        html: `<p>Le score d’une période est la moyenne des niveaux de certitude de tous les participants sur tous les jours de la période, ramenée sur 100. Un score de 100 signifie que tout le monde est Sûr tous les jours — rare dès que le groupe dépasse quatre personnes. Un score autour de 85 correspond typiquement à un groupe presque entièrement Sûr ou Probable, avec une incertitude mineure. En dessous de 70, il y a généralement au moins une personne Impossible ou plusieurs Peut-être : regardez le détail avant de décider.</p>`,
      },
      {
        heading: 'Un top 3 pour chaque durée',
        html: `<p>Si le groupe cherche un séjour de 4 à 7 jours, QuandOnPart affiche le top 3 des périodes de 4 jours, puis de 5, de 6 et de 7 jours. Comparez les durées entre elles : passer de 7 à 5 jours fait parfois bondir le score parce qu’on évite les jours où quelqu’un est indisponible. La bonne question n’est pas « quelle est la meilleure période » mais « quel couple durée-période réunit le mieux le groupe ». Dépliez le détail par personne de chaque suggestion pour voir qui est Sûr, qui hésite et qui bloque.</p>`,
      },
      {
        heading: 'Le calendrier en détail : la vue d’ensemble',
        html: `<p>L’analyse détaillée affiche un calendrier complet de la fenêtre du groupe, où chaque jour est coloré selon la moyenne du groupe ce jour-là, du rouge (0) au vert (100) en passant par le jaune. C’est l’outil pour comprendre la structure des réponses : on repère d’un coup d’œil les semaines vertes, les jours rouges récurrents (par exemple les lundis où deux personnes travaillent), et les zones jaunes où une relance ou une validation de congés pourrait tout changer. Si une seule journée rouge casse une belle période, demandez-vous si elle est vraiment impossible pour la personne concernée.</p>`,
      },
      {
        heading: 'Quand aucun créneau n’est parfait',
        html: `<p>Trois leviers, dans l’ordre. D’abord, <strong>réduire la durée</strong> : un séjour plus court trouve plus facilement sa place. Ensuite, <strong>élargir la fenêtre</strong> : le créateur du groupe peut modifier les dates du groupe pour explorer un mois de plus. Enfin, <strong>accepter un compromis assumé</strong> : une personne en Peut-être qui confirmera plus tard, ou qui rejoindra le groupe en cours de séjour. Ce qu’il faut éviter, c’est d’attendre indéfiniment le créneau parfait pendant que les prix des transports montent.</p>`,
      },
      {
        heading: 'Les réponses manquantes faussent la lecture',
        html: `<p>Un jour non rempli compte 0 dans le score, comme un Impossible. Si deux participants sur six n’ont pas répondu, tous les scores sont écrasés et le classement reflète surtout les réponses des quatre autres. Avant de trancher, vérifiez dans le détail que tout le monde a répondu, et relancez les retardataires. À l’inverse, si quelqu’un ne répondra jamais, le créateur peut le retirer du groupe pour obtenir des scores lisibles.</p>`,
      },
    ],
    example: `<p>Exemple fictif : sept amis cherchent 5 à 7 jours en septembre. Pour 7 jours, la meilleure période plafonne à 74 : deux personnes sont Impossible le premier week-end. Pour 5 jours, du mercredi 9 au dimanche 13 septembre, le score monte à 91 : six personnes Sûr ou Probable, une en Peut-être. Le calendrier en détail montre que tous les lundis sont jaunes à cause des cours de deux participants. Le groupe choisit les 5 jours, la personne en Peut-être confirme une semaine plus tard, et le séjour a lieu avec tout le monde — ce qu’un séjour de 7 jours aurait empêché.</p>
<p>Retenez aussi que le score ne dit pas tout : deux périodes au même score peuvent cacher des situations très différentes. L’une peut réunir tout le monde en Probable, l’autre cinq personnes Sûr et deux Impossible. La première est presque toujours préférable, car une incertitude se résout, tandis qu’une impossibilité exclut. C’est pour cela que le détail par personne accompagne chaque suggestion du top 3 : le score sert à trier, le détail sert à décider. Prenez l’habitude de déplier au moins la première suggestion de chaque durée avant de proposer une date au groupe.</p>`,
    conclusion:
      'Lisez le score comme une moyenne, comparez les durées entre elles, utilisez le calendrier en détail pour comprendre où ça bloque, et vérifiez que tout le monde a répondu avant de trancher.',
    related: [
      { path: '/guides/niveaux-de-certitude', label: 'Bien utiliser les niveaux de certitude' },
      { path: '/comment-ca-marche', label: 'Comment fonctionne QuandOnPart' },
    ],
  }),
  guide({
    path: '/guides/sortie-ou-anniversaire',
    title: 'Organiser une sortie ou un anniversaire : choisir le jour sans 200 messages',
    description:
      'Pour une sortie, un anniversaire ou un dîner de groupe, comment recueillir les disponibilités de beaucoup de monde et choisir le jour qui maximise les présents.',
    intro:
      'Organiser un anniversaire ou une sortie à dix, quinze ou vingt personnes par messages interposés est un cauchemar connu : chacun propose son jour, les réponses se perdent, et l’organisateur finit par choisir au hasard en espérant que « ça ira à la plupart ». Avec un groupe QuandOnPart de courte durée, la collecte prend deux minutes par personne et le choix devient évident, chiffres à l’appui, sans que l’organisateur ait à relire toute la conversation pour recompter les voix de chacun.',
    sections: [
      {
        heading: 'Une fenêtre courte et une durée d’un jour',
        html: `<p>Pour un anniversaire, proposez une fenêtre de trois à cinq semaines autour de la date symbolique, avec une durée de 1 à 2 jours : le jour même, ou le week-end complet si la fête peut durer. Chacun coche ses jours possibles. Pour une sortie d’une journée — randonnée, parc d’attractions, journée à la mer — même principe, en limitant éventuellement aux week-ends en ne gardant que les samedis et dimanches pertinents dans vos réponses.</p>`,
      },
      {
        heading: 'Plus le groupe est grand, plus les niveaux comptent',
        html: `<p>À quinze invités, il n’existera presque jamais un jour où tout le monde est Sûr. Les niveaux de certitude permettent de distinguer « je serai là » de « je ferai de mon mieux » et de « impossible ». Le classement fera ressortir le jour qui maximise les présents probables. Regardez aussi le détail : si les deux ou trois personnes indispensables — la personne fêtée, ses proches — sont Sûr un jour donné, ce jour peut l’emporter même avec un score global légèrement inférieur.</p>`,
      },
      {
        heading: 'Inviter sans compte, y compris les moins technophiles',
        html: `<p>Le lien d’invitation ouvre QuandOnPart dans le navigateur, avec le code du groupe déjà rempli : pas d’application à installer, pas de compte à créer, juste un prénom. Sur Android, le lien propose d’abord l’application ; sur iPhone, la version web fonctionne directement. C’est ce qui rend la collecte réaliste pour un groupe familial ou un groupe d’amis aux habitudes numériques variées.</p>`,
      },
      {
        heading: 'Annoncer le jour choisi et fermer la collecte',
        html: `<p>Une fois le jour décidé, annoncez-le clairement à tout le monde avec le lieu et l’heure, puis cessez de tenir compte des nouvelles réponses : sinon chaque retardataire relance le débat. Ceux qui ne pouvaient pas ce jour-là sont prévenus tôt et peuvent s’organiser. Pour un anniversaire surprise, gardez le groupe entre organisateurs et ne partagez le lien qu’aux invités concernés.</p>`,
      },
    ],
    example: `<p>Exemple fictif : pour les 30 ans de Marie, son frère crée un groupe du 5 au 27 juin, durée 1 à 2 jours, et invite quatorze personnes. Le samedi 13 juin obtient le meilleur score : onze Sûr, deux Probable, un Impossible. Le samedi 20, pourtant plus proche de la date d’anniversaire, ne réunit que huit personnes à cause d’un mariage et de départs en vacances. La fête a lieu le 13, avec treize présents sur quatorze invités — un bien meilleur résultat que le choix « au feeling » du 20.</p>
<p>Autre avantage pour les grands groupes : la collecte est asynchrone et silencieuse. Personne n’a besoin de suivre une conversation de deux cents messages ni de justifier publiquement son absence tel ou tel jour ; chacun coche ses disponibilités en deux minutes, quand il veut. L’organisateur, lui, voit en un coup d’œil combien de réponses manquent encore et peut relancer uniquement les retardataires, au lieu de répéter la question à tout le groupe. Pour un mariage, un baptême ou une cousinade, la même méthode s’applique en élargissant la fenêtre à deux ou trois mois et en gardant une durée d’un à deux jours.</p>
<p>Pensez enfin au lieu : si la sortie dépend d’une réservation — restaurant, salle, activité — choisissez le jour d’abord, réservez ensuite, et annoncez les deux ensemble. Annoncer un lieu sans date, ou une date sans lieu, laisse le projet dans le flou et fait chuter les confirmations.</p>`,
    conclusion:
      'Fenêtre de quelques semaines, durée d’un ou deux jours, invitation par lien sans compte, et décision sur le jour qui maximise les présents : la méthode marche aussi bien pour un anniversaire que pour une sortie. Et si le groupe est très grand, ne cherchez pas l’unanimité : un jour qui réunit quatre-vingts pour cent des invités, annoncé tôt et clairement, vaut mieux qu’un jour parfait cherché pendant un mois pendant que les salles et les restaurants se remplissent.',
    related: [
      { path: '/guides/vacances-en-famille', label: 'Coordonner des vacances en famille' },
      { path: '/faq', label: 'Questions fréquentes sur QuandOnPart' },
    ],
  }),
  guide({
    path: '/guides/vacances-en-famille',
    title: 'Vacances en famille : coordonner plusieurs foyers et générations',
    description:
      'Vacances scolaires, congés de plusieurs foyers, grands-parents peu à l’aise avec le numérique : comment trouver la semaine commune d’une grande famille.',
    intro:
      'Réunir trois générations en vacances tient du casse-tête : les vacances scolaires des enfants, les congés de chaque foyer, les rendez-vous médicaux des grands-parents, et parfois une maison familiale réservée par plusieurs branches. La bonne nouvelle : ces contraintes sont connues longtemps à l’avance. Il suffit de les mettre au même endroit.',
    sections: [
      {
        heading: 'Partez des vacances scolaires, élargissez un peu',
        html: `<p>La fenêtre de départ est souvent imposée par l’école : par exemple les deux semaines des vacances de printemps. Créez le groupe sur cette fenêtre, en ajoutant quelques jours de marge avant et après pour les foyers sans enfants scolarisés, qui peuvent arriver plus tôt ou repartir plus tard. Une durée en fourchette, par exemple 5 à 9 jours, laisse la place aux séjours décalés : tout le monde n’a pas besoin d’être présent exactement les mêmes jours pour se croiser une bonne partie du séjour.</p>`,
      },
      {
        heading: 'Un participant par foyer suffit souvent',
        html: `<p>Inutile d’inscrire chaque membre de la famille : un représentant par foyer peut répondre pour son foyer entier, en tenant compte de ses contraintes internes. Cela simplifie la collecte et évite que les grands foyers pèsent plus lourd dans le score que les personnes seules. Si un foyer hésite entre deux semaines, il répond Probable sur l’une et Peut-être sur l’autre plutôt que de bloquer la décision.</p>`,
      },
      {
        heading: 'Aider les participants peu à l’aise avec le numérique',
        html: `<p>Le lien d’invitation ne demande ni compte ni installation : il s’ouvre dans le navigateur du téléphone, le code est prérempli, seul un prénom est demandé. Pour un grand-parent, un appel de cinq minutes en partageant le lien par message suffit généralement. En dernier recours, un membre de la famille peut créer le participant à sa place depuis son propre téléphone et remplir ses disponibilités avec lui au téléphone — les réponses restent modifiables ensuite.</p>`,
      },
      {
        heading: 'Gérer les arrivées et départs décalés',
        html: `<p>Dans une grande famille, la période parfaite pour tous est rare, mais une période où chaque foyer croise les autres plusieurs jours est un succès. Lisez le calendrier en détail de l’analyse : il montre les jours où la moyenne familiale est la plus haute, donc les jours de présence maximale. Placez les moments forts — le grand repas, la photo de famille — sur ces jours-là, et laissez les bords du séjour plus libres.</p>`,
      },
      {
        heading: 'Anticiper d’une année sur l’autre',
        html: `<p>Les locations familiales et les maisons partagées se réservent tôt. Dès la fin d’un séjour, créez le groupe de l’année suivante avec la fenêtre probable : chacun remplira ses contraintes au fil de l’eau, et la décision pourra être prise dès que les congés des uns et des autres seront connus, sans repartir de zéro.</p>`,
      },
    ],
    example: `<p>Exemple fictif : quatre foyers veulent se retrouver pendant les vacances d’été, entre le 11 juillet et le 23 août, pour 6 à 10 jours. Le foyer A est contraint par les congés imposés de l’usine : Sûr du 1<sup>er</sup> au 16 août seulement. Le foyer B, avec des enfants en colonie fin juillet, est Probable en août. Les grands-parents sont Sûr partout sauf une semaine de cure début août. Le foyer C est Peut-être en juillet, Sûr après le 8 août. La meilleure période ressort du 9 au 16 août : tout le monde y est Sûr ou Probable, et les grands-parents rentrent de cure le 8. Le grand repas familial est placé le 15 août, jour de présence maximale.</p>
<p>On voit dans cet exemple que la contrainte la plus rigide — les congés imposés du foyer A — a en réalité simplifié la décision : elle a réduit la fenêtre utile à deux semaines, et les autres foyers se sont positionnés à l’intérieur. Quand une contrainte ferme existe dans la famille, dites-la tôt et mettez-la en Impossible dans le calendrier plutôt que de la découvrir après avoir choisi une semaine. À l’inverse, les foyers flexibles rendent service à tout le monde en répondant Probable sur une large période : ce sont eux qui permettent au créneau commun d’exister.</p>`,
    conclusion:
      'Fenêtre calée sur les vacances scolaires avec un peu de marge, un représentant par foyer, un lien simple pour les grands-parents, et les moments forts placés sur les jours de présence maximale : la grande famille trouve sa semaine commune. L’essentiel est de recueillir les contraintes de chacun au même endroit et assez tôt, plutôt que de découvrir les incompatibilités une à une au téléphone pendant tout le printemps.',
    related: [
      { path: '/guides/organiser-vacances-entre-amis', label: 'Organiser des vacances entre amis' },
      { path: '/guides/sortie-ou-anniversaire', label: 'Organiser une sortie ou un anniversaire' },
    ],
  }),
];

export const GUIDES_HUB = {
  path: '/guides',
  title: 'Guides pour organiser vos dates en groupe',
  description:
    'Guides pratiques QuandOnPart : vacances entre amis, week-ends communs, niveaux de certitude, lecture des résultats, anniversaires et vacances en famille.',
  body: `
<h1>Guides pour organiser vos dates en groupe</h1>
${UPDATED}
<p class="lead">Trouver une date qui convient à tout un groupe est un problème d’organisation autant que d’agendas. Ces guides expliquent, exemples concrets à l’appui, comment s’y prendre pour des vacances, un week-end, un anniversaire ou une réunion de famille — et comment QuandOnPart aide à décider sans fil de messages interminable.</p>
${GUIDE_PAGES.map(
  (g) => `<section class="card"><h2><a href="${g.path}">${g.title}</a></h2><p>${g.description}</p></section>`,
).join('\n')}
<a class="cta" href="/">Créer ou rejoindre un groupe</a>
<p>Vous découvrez QuandOnPart ? Commencez par <a href="/comment-ca-marche">Comment ça marche</a> ou la <a href="/faq">FAQ</a>.</p>`,
};

export const ABOUT_PAGE = {
  path: '/a-propos',
  title: 'À propos de QuandOnPart',
  description:
    'Qui édite QuandOnPart, pourquoi ce service gratuit existe, comment il est financé et comment contacter l’éditeur.',
  body: `
<h1>À propos de QuandOnPart</h1>
${UPDATED}
<p class="lead">QuandOnPart est un service gratuit qui aide les groupes — amis, familles, collègues, équipes de sport — à trouver des dates communes pour des vacances, des week-ends et des sorties, sans compte et sans fil de messages interminable.</p>
<h2>Qui édite QuandOnPart ?</h2>
<p>QuandOnPart est édité par <strong>Lucas Grand</strong>, étudiant en double licence mathématiques-économie en France. Le service est développé et hébergé de manière indépendante, sans entreprise derrière : une application Android, une version web pour iPhone et ordinateur, et un serveur qui synchronise les groupes entre les participants.</p>
<h2>Pourquoi ce service existe</h2>
<p>Tout projet de groupe commence par la même question : « on part quand ? ». Les réponses arrivent en ordre dispersé, les incertitudes ne sont pas dites, et la décision traîne jusqu’à ce que les prix montent ou que le projet s’essouffle. QuandOnPart remplace ce chaos par un calendrier partagé où chacun indique ses disponibilités avec un niveau de certitude — Sûr, Probable, Peut-être, Peu probable, Impossible — puis classe les périodes possibles pour chaque durée recherchée. Nos <a href="/guides">guides</a> détaillent la méthode pour les vacances entre amis, les week-ends, les anniversaires et les réunions de famille.</p>
<h2>Comment le service est financé</h2>
<p>QuandOnPart est gratuit pour les utilisateurs. L’hébergement et le développement sont financés par une publicité limitée et encadrée : une publicité volontaire peut débloquer une analyse détaillée, et une publicité plein écran rare peut apparaître au maximum une fois par jour après la consultation des résultats. Il n’y a pas de bannière permanente, et jamais de publicité pendant que vous remplissez vos disponibilités.</p>
<h2>Vos données</h2>
<p>Pas de compte, pas d’adresse e-mail demandée : seul un prénom est nécessaire pour rejoindre un groupe, et vos disponibilités ne sont visibles que des membres qui possèdent le code du groupe. Le détail des données traitées figure dans la <a href="/privacy">politique de confidentialité</a>.</p>
<h2>Contact</h2>
<p>Une question, un bug, une idée d’amélioration ou une demande concernant vos données ? Écrivez à <a href="mailto:quandonpart.support@gmail.com">quandonpart.support@gmail.com</a>.</p>
<a class="cta" href="/">Créer ou rejoindre un groupe</a>`,
};
