'use strict';
/* Problèmes de probas du module « Probas ».

   Source : Dirk Bester, « A Practical Guide to Quantitative Finance Interviews :
   The Quantitative Primer » (github.com/dwcoder/QuantitativePrimer, v1.2.0),
   questions posées en vrai lors d'entretiens quant.
   Licence : Creative Commons Attribution-ShareAlike 4.0 International
   (creativecommons.org/licenses/by-sa/4.0/).
   Modifications : énoncés repris en anglais (formules en texte simple),
   solutions résumées et traduites en français ; vérification numérique des réponses.
   CE FICHIER EST DONC LUI AUSSI SOUS LICENCE CC BY-SA 4.0.

   Format d'un problème :
     id, topic, diff (1 à 3), ctx (type d'entretien), q (énoncé),
     a : { type: 'num', v: valeur, tol: tolérance relative } | { type: 'choice', opts: [...], ok: indice } | { type: 'open' }
     ans (réponse courte), sol (solution résumée).
*/
var PB_SOURCE = {
  primer: {
    name: 'The Quantitative Primer (D. Bester)',
    lic: 'CC BY-SA 4.0',
    url: 'https://github.com/dwcoder/QuantitativePrimer'
  }
};

var PB_TOPICS = ['Dénombrement', 'Probas conditionnelles', 'Espérance et jeux', 'Probas géométriques', 'Lois et variables', 'Processus', 'Stats', 'Énigmes'];

var PB_PROBLEMS = [
  { id: 'qp-rolltwodice', src: 'primer', topic: 'Dénombrement', diff: 1, ctx: 'Face-to-face, 1 hour',
    q: 'Roll two dice. What is the probability that one is larger than the other?',
    a: { type: 'num', v: 5 / 6, tol: 0.005 }, ans: '5/6 (ou 5/12 si l’on demande que le dé A dépasse le dé B)',
    sol: 'Dessine le carré 6 × 6 des issues. « L’un est plus grand que l’autre » = les deux dés sont différents : tout sauf la diagonale, (36 − 6)/36 = 5/6. Si l’intervieweur veut « A > B », c’est un seul des deux triangles : 15/36 = 5/12. Dans ce genre de question, dessiner le carré va plus vite que n’importe quel calcul.' },

  { id: 'qp-bagnsockstwored', src: 'primer', topic: 'Dénombrement', diff: 1, ctx: 'Phone interview, 45 minutes',
    q: 'A bag contains N socks, some black and some red. If two random socks are picked, the probability that they are both red is 1/2. What is the smallest possible value of N?',
    a: { type: 'num', v: 4, tol: 0 }, ans: 'N = 4 (avec 3 rouges)',
    sol: 'Avec r rouges : (r/N) × ((r − 1)/(N − 1)) = 1/2. N = 2 ou 3 ne marche pas. Pour N = 4 : r(r − 1)/12 = 1/2, soit r(r − 1) = 6, donc r = 3.' },

  { id: 'qp-drop20cards', src: 'primer', topic: 'Dénombrement', diff: 2, ctx: 'Phone interview, 1 hour',
    q: 'I have a deck of 52 cards. I shuffle the deck and drop 20 cards randomly into a shredder. You then draw two cards from what remains. What is the probability that they are both aces?',
    a: { type: 'num', v: 1 / 221, tol: 0.01 }, ans: '1/221 ≈ 0,45 %',
    sol: 'Les 20 cartes détruites, inconnues, ne changent rien : par symétrie, les deux cartes tirées sont deux cartes uniformes du jeu complet. P = (4/52) × (3/51) = 1/221. Le calcul direct (en sommant sur le nombre d’as détruits) donne la même chose, mais il est long et facile à rater sous pression.' },

  { id: 'qp-bayeslawdisease', src: 'primer', topic: 'Probas conditionnelles', diff: 1, ctx: 'Phone interview, 45 minutes',
    q: 'One percent of people in the world have a given disease, and the test for it is imperfect. The test has an 80% chance of showing positive if you have the disease, but if you do not, there is a 10% chance of a false positive. What is the probability that you actually have the disease if your test is positive?',
    a: { type: 'num', v: 8 / 107, tol: 0.01 }, ans: '8/107 ≈ 7,5 %',
    sol: 'Bayes : P(M | +) = 0,8 × 0,01 / (0,8 × 0,01 + 0,1 × 0,99) = 0,008 / 0,107 ≈ 0,075. La maladie est rare et les faux positifs nombreux : parmi les positifs, la grande majorité sont sains.' },

  { id: 'qp-bayescoins', src: 'primer', topic: 'Probas conditionnelles', diff: 2, ctx: 'Face-to-face, 1 hour',
    q: 'You have a bag with 1000 coins. One of them is double-headed, the other 999 are fair. I pick one coin at random and flip it ten times. It comes up heads all ten times. What is the probability that I selected the double-headed coin?',
    a: { type: 'num', v: 1024 / 2023, tol: 0.01 }, ans: '1024/2023 ≈ 0,506',
    sol: 'P(truquée | 10 piles) = (1/1000) / (1/1000 + (999/1000)(1/2¹⁰)) = 1024/(1024 + 999) ≈ 0,506. Intuition attendue : choisir la pièce truquée (1/1000) et faire 10 piles avec une pièce normale (1/1024) sont à peu près aussi probables, donc environ 1/2.' },

  { id: 'qp-judgescorrectverdict', src: 'primer', topic: 'Probas conditionnelles', diff: 2, ctx: 'Phone interview, 45 minutes',
    q: 'Three judges reach the correct verdict with probabilities p, p and 1/2 respectively (independently). A verdict is only decided if at least two judges agree. What is the probability that the court reaches the correct verdict?',
    a: { type: 'open' }, ans: 'p',
    sol: 'Il faut au moins deux juges justes. P = p²·(1/2) [les trois] + p²·(1/2) [1 et 2 seulement] + 2·p(1 − p)·(1/2) [le 3e et un seul des deux autres] = p² + p − p² = p. Le 3e juge, qui tire à pile ou face, ne change rien. Attention : pas de coefficient binomial, les juges n’ont pas tous le même p.' },

  { id: 'qp-coin100flipsgamble', src: 'primer', topic: 'Espérance et jeux', diff: 2, ctx: 'Phone interview, 45 minutes',
    q: 'You flip 100 fair coins. If 60 or more land on heads, you win £10; otherwise you win nothing. Should you play this game for £1?',
    a: { type: 'choice', opts: ['Yes', 'No'], ok: 1 }, ans: 'Non : le jeu vaut environ 0,28 £',
    sol: 'Le nombre de piles suit une binomiale (100 ; 1/2), approchée par une normale de moyenne 50 et d’écart-type 5. 60 est à 2 écarts-types : P(≥ 60) ≈ 2,5 %, donc le jeu vaut environ 10 × 0,025 = 0,25 £ (valeur exacte : 2,84 %, soit 0,28 £). Payer 1 £ a une espérance négative : un joueur rationnel et neutre au risque refuse.' },

  { id: 'qp-addnumbersgame', src: 'primer', topic: 'Espérance et jeux', diff: 2, ctx: 'Phone interview, 1 hour',
    q: 'We play a game with the integers from 1 to 10. You start and say a number between 1 and 10. Then I add a number between 1 and 10 to yours and say the result. Then you add a number between 1 and 10 to mine, and so on. The first person to say 50 wins. How much would you wager on this game?',
    a: { type: 'open' }, ans: 'Tout : en commençant par 6, on gagne à coup sûr (6, 17, 28, 39, 50)',
    sol: 'Ce n’est pas un jeu de hasard. On raisonne à rebours : pour dire 50, il faut avoir dit 39 (l’adversaire dit alors entre 40 et 49). Pour dire 39, il faut avoir dit 28, puis 17, puis 6. On commence par 6 et on dit toujours le nombre suivant de la suite (pas de 11) : victoire certaine, donc on mise tout.' },

  { id: 'qp-twournsallocateballs', src: 'primer', topic: 'Espérance et jeux', diff: 2, ctx: 'Online pair-programming interview, 60 minutes',
    q: 'You have two urns, five red balls and five blue balls. You can distribute the balls into the urns any way you like, but each urn must contain at least one ball. I choose one urn at random (p = 0.5) and draw one ball from it. If it is blue, you win. How should you distribute the balls to maximise your probability of winning? (In the interview: solve it in Python or C++ while I watch.)',
    a: { type: 'num', v: 13 / 18, tol: 0.005 }, ans: '1 bleue seule dans une urne, les 9 autres dans l’autre : P = 13/18 ≈ 0,722',
    sol: 'Une urne qui ne contient qu’une boule bleue gagne à coup sûr. L’autre contient 4 bleues et 5 rouges : P = 1/2 × 1 + 1/2 × 4/9 = 13/18. En entretien, on peut aussi tester toutes les répartitions (b₁, r₁) par une double boucle et garder la meilleure.' },

  { id: 'qp-stickbreak', src: 'primer', topic: 'Probas géométriques', diff: 2, ctx: 'Onsite, 5 interviews, 3 hours',
    q: 'Break a 1 m stick in two random places. What is the probability that the three resulting pieces form a triangle?',
    a: { type: 'num', v: 0.25, tol: 0.005 }, ans: '1/4',
    sol: 'Les trois morceaux forment un triangle si et seulement si chacun mesure moins de 1/2. Avec les deux points de coupe X, Y uniformes sur [0, 1], on dessine le carré unité : la zone favorable est formée de deux petits triangles d’aire 1/8 chacun, soit 1/4 au total.' },

  { id: 'qp-romeojuliet', src: 'primer', topic: 'Probas géométriques', diff: 1, ctx: 'Phone interview, 50 minutes',
    q: 'Romeo and Juliet agree to meet between 08:00 and 09:00. Each arrives at a random time within the hour and then waits 15 minutes. What is the probability that they meet?',
    a: { type: 'num', v: 7 / 16, tol: 0.005 }, ans: '7/16',
    sol: 'Ils se rencontrent si |X − Y| < 1/4 heure. Dans le carré unité, la zone où ils se ratent est faite de deux triangles de côté 3/4 : aire 2 × (1/2)(3/4)² = 9/16. Donc P = 1 − 9/16 = 7/16.' },

  { id: 'qp-iszerocorrelationindependent', src: 'primer', topic: 'Lois et variables', diff: 1, ctx: 'Phone interview, 45 minutes',
    q: 'X ~ Normal(0, 1) and Y ~ Normal(0, 1). If their correlation coefficient is 0, are X and Y independent?',
    a: { type: 'choice', opts: ['Yes', 'No'], ok: 1 }, ans: 'Non (pas nécessairement)',
    sol: 'La corrélation ne mesure que la dépendance linéaire. Exemple : Y = Z·X avec Z = ±1 équiprobable, indépendant de X. Y suit aussi une N(0, 1), Cov(X, Y) = 0, mais |Y| = |X| : ils sont très dépendants. (Seul un couple GAUSSIEN décorrélé est indépendant.)' },

  { id: 'qp-iszerocovarianceindependent', src: 'primer', topic: 'Lois et variables', diff: 1, ctx: 'Onsite, 5 interviews, 3 hours',
    q: 'If Cov(X, Y) = 0, are X and Y independent?',
    a: { type: 'choice', opts: ['Yes', 'No'], ok: 1 }, ans: 'Non',
    sol: 'Contre-exemple : X ~ N(0, 1), Z = ±1 équiprobable indépendant de X, Y = ZX. Cov(X, Y) = E(X²Z) − E(X)E(ZX) = E(X²)E(Z) − 0 = 0 car E(Z) = 0. Pourtant Y dépend clairement de X.' },

  { id: 'qp-constructzerocorrelation', src: 'primer', topic: 'Lois et variables', diff: 2, ctx: 'Onsite, 5 interviews, 3 hours',
    q: 'X ~ Normal(0, 1) and Y is independent of X with P(Y = −1) = P(Y = 1) = 1/2. What is the cumulative distribution function of Z = XY?',
    a: { type: 'open' }, ans: 'Z ~ N(0, 1) : F_Z = Φ',
    sol: 'P(Z < x) = ½ P(X < x) + ½ P(−X < x) = ½ Φ(x) + ½ Φ(x) = Φ(x), par symétrie de la loi normale. Multiplier par ±1 revient à retourner aléatoirement la valeur autour de 0, ce qui ne change pas une loi symétrique.' },

  { id: 'qp-normalfourthmoment', src: 'primer', topic: 'Lois et variables', diff: 2, ctx: 'Face-to-face, 1 hour',
    q: 'Derive E(X⁴) where X ~ Normal(0, σ²).',
    a: { type: 'open' }, ans: '3σ⁴',
    sol: 'Méthode rapide : fonction génératrice des moments M(t) = exp(σ²t²/2), et E(X⁴) = M⁽⁴⁾(0) = 3σ⁴ (le coefficient de t⁴ est σ⁴/8, multiplié par 4! = 24). Méthode par intégration par parties : u = x³, dv = x·exp(−x²/2σ²) dx donne E(X⁴) = 3σ²·E(X²) = 3σ⁴.' },

  { id: 'qp-bivariatenormalmax', src: 'primer', topic: 'Lois et variables', diff: 3, ctx: 'Face-to-face, 1 hour',
    q: '(X, Y) is bivariate normal with means 0, variances 1 and correlation ρ. Find E[max(X, Y)].',
    a: { type: 'open' }, ans: '√((1 − ρ)/π)',
    sol: 'Astuce : max(x, y) = (x + y + |x − y|)/2. Comme E(X) = E(Y) = 0, E(max) = ½ E|X − Y|. Or X − Y ~ N(0, 2(1 − ρ)), et pour W ~ N(0, s²), E|W| = s·√(2/π). Donc E(max) = ½ √(2(1 − ρ)) √(2/π) = √((1 − ρ)/π). L’intervieweur regarde surtout ta démarche : en 10 minutes, la preuve complète est rarement attendue.' },

  { id: 'qp-epiandpie', src: 'primer', topic: 'Énigmes', diff: 2, ctx: 'Onsite, 5 interviews, 3 hours',
    q: 'Which is larger, e^π or π^e?',
    a: { type: 'choice', opts: ['e^π', 'π^e'], ok: 0 }, ans: 'e^π (≈ 23,14 contre ≈ 22,46)',
    sol: 'Compare ln(x)/x : e^π > π^e ⇔ π ln e > e ln π ⇔ ln(e)/e > ln(π)/π. La fonction f(x) = ln(x)/x a pour dérivée (1 − ln x)/x², donc atteint son maximum en x = e. Donc f(e) > f(π), et e^π > π^e.' },

  { id: 'qp-criminalsinfield', src: 'primer', topic: 'Énigmes', diff: 2, ctx: 'Onsite, 6 interviews, 6 hours',
    q: 'You are guarding 100 murderers in a field with a gun containing a single bullet. A murderer tries to escape if he has a non-zero probability of surviving, and does not try if he is certain to die. How do you stop them from escaping?',
    a: { type: 'open' }, ans: 'Annoncer qu’en cas d’évasion d’un groupe, on abat celui qui a le plus grand numéro (ou le plus grand)',
    sol: 'Seul, un prisonnier ne s’évade pas (mort certaine). À deux, chacun a 1/2 de survivre et tente sa chance, sauf si l’on désigne d’avance celui qui sera abattu : il ne tente rien, et l’autre se retrouve seul. On généralise par récurrence : on numérote les prisonniers et on annonce que, dans tout groupe qui tente de s’évader, celui qui a le plus grand numéro sera abattu. Aucun groupe ne tente quoi que ce soit.' },

  { id: 'qp-simplerandomwalkhittingprobability', src: 'primer', topic: 'Processus', diff: 2, ctx: 'Video interview, 1 hour',
    q: 'Simple random walk X_t = Z₁ + … + Z_t with P(Zᵢ = 1) = P(Zᵢ = −1) = 1/2. If the walk starts at k (X₀ = k), what is the probability that it hits l before hitting 0, where 0 < k < l?',
    a: { type: 'open' }, ans: 'k/l',
    sol: 'La marche est une martingale. Au temps d’arrêt T (premier passage en 0 ou en l), le théorème d’arrêt donne E(X_T) = X₀ = k. Or X_T vaut 0 ou l : k = l × P(atteindre l d’abord). Donc P = k/l (ruine du joueur, cas équitable).' },

  { id: 'qp-twopiecesofwood', src: 'primer', topic: 'Stats', diff: 2, ctx: 'Phone interview, 45 minutes',
    q: 'You have two pieces of wood of lengths a and b (a < b) and a measuring device whose error has variance σ². Each use costs £1 and you only have £2. What is the best strategy to measure a and b with minimal variance?',
    a: { type: 'open' }, ans: 'Mesurer s = a + b (bout à bout) et d = b − a (côte à côte) : chaque longueur a une variance σ²/2',
    sol: 'Naïvement, une mesure chacun donne une variance σ² pour a et pour b. Mieux : mesurer la somme s = a + b et la différence d = b − a. Alors a = (s − d)/2 et b = (s + d)/2, sans biais, avec Var = (σ² + σ²)/4 = σ²/2. Chaque mesure sert aux deux longueurs.' },

  { id: 'qp-normalestimatorssamplingdistribution', src: 'primer', topic: 'Stats', diff: 3, ctx: 'Face-to-face, 1 hour',
    q: 'Y ~ Normal(μ, σ²). 10⁶ people each draw 1000 samples from this distribution and estimate μ and σ². How should they do it? If you draw a histogram of the 10⁶ estimates of μ and of σ², what are their distributions? How would you prove the exact sampling distribution of the variance estimator?',
    a: { type: 'open' }, ans: 'μ̂ = moyenne ~ N(μ, σ²/1000) ; (n − 1)s²/σ² ~ χ²(n − 1) avec s² = Σ(Yᵢ − Ȳ)²/(n − 1)',
    sol: 'Estimateurs : la moyenne empirique Ȳ et la variance corrigée s² = Σ(Yᵢ − Ȳ)²/(n − 1) (ou celle du maximum de vraisemblance, divisée par n, biaisée). Ȳ ~ N(μ, σ²/n) : histogramme en cloche, centré en μ. (n − 1)s²/σ² ~ χ² à n − 1 degrés de liberté (théorème de Cochran) : pour n = 1000, c’est presque une normale. Pour la preuve : écrire Σ(Yᵢ − μ)² = Σ(Yᵢ − Ȳ)² + n(Ȳ − μ)², utiliser l’indépendance de Ȳ et s² et les fonctions génératrices des moments, ou la formule du changement de variable f_Z(x) = f_X(g⁻¹(x))·|d g⁻¹(x)/dx|.' }
];

// Sites d'entraînement (liens seulement : leur contenu n'est pas recopié).
var PB_SITES = [
  { id: 'quantvault', name: 'QuantVault', url: 'https://quantvault.org/probability-interview-questions.html',
    desc: 'Le plus proche de LeetCode : environ 500 problèmes de probas classés facile / moyen / difficile, solutions détaillées. Une partie est gratuite. Suivi de progression avec un compte gratuit (Google ou GitHub).' },
  { id: 'brainstellar', name: 'Brainstellar', url: 'https://brainstellar.com/',
    desc: 'Énigmes de probas gratuites (filtre « probability »), très proches de ce qui tombe en entretien. Pas de suivi de progression : note-les ici.' },
  { id: 'openquant', name: 'OpenQuant', url: 'https://openquant.co/questions',
    desc: 'Questions par entreprise et test chronométré gratuit de 30 min (probas, stats, énigmes) : à faire à chaque point d’étape pour mesurer tes progrès.' },
  { id: 'janestreet', name: 'Jane Street Puzzles', url: 'https://www.janestreet.com/puzzles/',
    desc: 'Une énigme par mois, difficile, avec les archives et les solutions. Pour le plaisir et la culture Jane Street.' },
  { id: 'primer', name: 'The Quantitative Primer', url: 'https://github.com/dwcoder/QuantitativePrimer',
    desc: 'Le livre libre (CC BY-SA) d’où viennent les problèmes de ce module, avec les solutions complètes et des conseils d’entretien.' }
];
