// Canadian French. One entry per line: English || French.
// Covers everything visitors see (web, entry, exit, pay station), sign-in, shared controls, and portal menus and titles.
// Run `node tests/strings.mjs --all` to list staff text that still shows in English. A translator should review all of this before launch.
const TEXT = `
Active || Actif
active || Actif
Passage confirmed || Passage confirmé
Succeeded || Réussi
Resolved || Résolu
Sent || Envoyé
Done || Terminé
Failed || Échec
Rejected || Refusé
Critical || Critique
High || Élevé
Medium || Moyen
Expired || Expiré
Requested || Demandé
Pending || En attente
Issued || Émis
In review || En révision
Open || Ouvert
Acknowledged || Confirmé
Unknown || Inconnu
Queued || En file
Sending || Envoi en cours
Exception || Exception
Provisional || Provisoire
Paid || Payé
Confirming || Confirmation en cours
In progress || En cours
Declined || Refusé
Cancelled || Annulé
Not authorized || Non autorisé
At the gate || À la barrière
Used || Utilisé
Under review || En révision
Amount due || Montant dû
Extra due || Supplément dû
Free period || Période gratuite
Covered || Couvert
Out of paper || Plus de papier
Exit only || Sortie seulement
Closed || Fermé
OK || OK
Online || En ligne
Offline || Hors ligne
Degraded || Fonctionnement réduit
Revoked || Révoqué
Suspended || Suspendu
Disabled || Désactivé
Onboarding || En préparation
Published || Publié
Draft || Brouillon
Submitted || Soumis
Invited || Invité
Inactive || Inactif
Approved || Approuvé
Refunded || Remboursé
Exhausted || Épuisé
Demo controls || Commandes de démo
Copy {x} || Copier {x}
Close || Fermer
Confirm || Confirmer
Your password or code isn’t right. || Votre mot de passe ou votre code est incorrect.
Recorded in the audit log. || Inscrit au journal d’audit.
Reason || Motif
At least 10 characters. Saved in the audit log. || Au moins 10 caractères. Inscrit au journal d’audit.
Enter a reason of at least 10 characters. || Entrez un motif d’au moins 10 caractères.
Confirm it’s you || Confirmez votre identité
Password || Mot de passe
6-digit code || Code à 6 chiffres
Demo password: demo || Mot de passe de démo : demo
Demo code: 123456 || Code de démo : 123456
Cancel || Annuler
Save || Enregistrer
Edit || Modifier
Add || Ajouter
Approve || Approuver
Reject || Refuser
All || Tous
Nothing here yet || Rien à afficher pour l’instant
Pages || Pages
Previous || Précédent
Page {a} of {b} || Page {a} de {b}
Next || Suivant
Empty || Vide
From {a} to {b} || De {a} à {b}
Recorded offline || Enregistré hors ligne
That code isn’t right. Try the newest one. || Ce code est incorrect. Essayez le plus récent.
Too many attempts. Try again in 10 minutes, or reset your password. || Trop de tentatives. Réessayez dans 10 minutes ou réinitialisez votre mot de passe.
Email or password incorrect. || Courriel ou mot de passe incorrect.
Username or password incorrect. || Nom d’utilisateur ou mot de passe incorrect.
Enter your code || Entrez votre code
Reset your password || Réinitialisez votre mot de passe
If an account exists, we sent a reset link. It works once and signs you out everywhere else. || Si un compte existe, nous avons envoyé un lien. Il fonctionne une seule fois et ferme toutes vos autres sessions.
Back to sign in || Retour à la connexion
Person || Personne
Demo: choose who to sign in as. || Démo : choisissez la personne qui se connecte.
Open your authenticator app and enter the 6-digit code. || Ouvrez votre application d’authentification et entrez le code à 6 chiffres.
Continue || Continuer
Sign in || Se connecter
Sign in to your hospital || Connexion à votre hôpital
Sign in to MediGate || Connexion à MediGate
Forgot your password? || Mot de passe oublié?
Are you still there? || Êtes-vous toujours là?
You’ll be signed out in less than a minute. || Vous serez déconnecté dans moins d’une minute.
Sign out || Se déconnecter
Stay signed in || Rester connecté
You were signed out because you were away. || Vous avez été déconnecté en raison de votre inactivité.
This hospital’s account is no longer active. Contact MediGate. || Le compte de cet hôpital n’est plus actif. Communiquez avec MediGate.
Menu || Menu
Main || Principal
For your security, please scan your ticket again or enter your reference. || Pour votre sécurité, balayez de nouveau votre billet ou entrez votre référence.
Online parking services for this hospital are no longer available. || Les services de stationnement en ligne de cet hôpital ne sont plus offerts.
Online parking services for this hospital aren’t available yet. || Les services de stationnement en ligne de cet hôpital ne sont pas encore offerts.
Parking office || Bureau du stationnement
We can’t reach parking services right now || Les services de stationnement sont inaccessibles pour le moment
Try again || Réessayer
Pay at a pay station or at the exit. For help, call {x}. || Payez à une borne ou à la sortie. Pour obtenir de l’aide, appelez au {x}.
Parking || Stationnement
You’re offline. This information may be out of date. || Vous êtes hors ligne. Ces renseignements ne sont peut-être pas à jour.
Help || Aide
Privacy and accessibility || Confidentialité et accessibilité
Parking by MediGate || Stationnement par MediGate
Finding your parking || Recherche de votre stationnement
Back || Retour
Pay for parking || Payer le stationnement
Scan the code on your ticket with your phone camera, or enter its reference. || Balayez le code de votre billet avec l’appareil photo de votre téléphone ou entrez sa référence.
Find my parking || Trouver mon stationnement
Check a patient pass || Vérifier un laissez-passer patient
Find a receipt || Trouver un reçu
Get help || Obtenir de l’aide
You can still pay for a vehicle that’s already inside. || Vous pouvez toujours payer pour un véhicule déjà à l’intérieur.
Enter the reference printed on your ticket. || Entrez la référence imprimée sur votre billet.
Enter your licence plate. || Entrez votre plaque d’immatriculation.
How to find it || Mode de recherche
Ticket reference || Référence du billet
Plate and reference || Plaque et référence
For your security, we need both. || Pour votre sécurité, les deux sont requis.
Licence plate || Plaque d’immatriculation
Printed under the code on your ticket || Imprimée sous le code de votre billet
Too many attempts. Try again in {n} minutes. || Trop de tentatives. Réessayez dans {n} minutes.
We couldn’t find this ticket. Check the reference on your ticket and try again. || Nous n’avons pas trouvé ce billet. Vérifiez la référence sur votre billet et réessayez.
You can also try the ticket reference alone. || Vous pouvez aussi essayer la référence du billet seulement.
Still stuck? Press Help at any gate or call {x}. || Encore besoin d’aide? Appuyez sur Aide à une barrière ou appelez au {x}.
Show my parking || Afficher mon stationnement
Demo: scan a ticket || Démo : balayer un billet
Converted || Converti
This parking is managed by the hospital || Ce stationnement est géré par l’hôpital
You don’t need to pay here. Questions? Call {x}. || Vous n’avez pas à payer ici. Des questions? Appelez au {x}.
This ticket was not used || Ce billet n’a pas été utilisé
No payment is needed. || Aucun paiement n’est requis.
Your entry hasn’t been confirmed yet || Votre entrée n’est pas encore confirmée
Drive through the entry gate, then check again. || Franchissez la barrière d’entrée, puis vérifiez de nouveau.
Check again || Vérifier de nouveau
Exited || Sorti
Your parking has ended || Votre stationnement est terminé
If you were charged after leaving, the hospital will review it and refund any duplicate. || Si un montant vous a été facturé après votre départ, l’hôpital le vérifiera et remboursera tout doublon.
Left {x}. Thank you for your visit. || Sortie : {x}. Merci de votre visite.
View receipt || Voir le reçu
Entry not confirmed yet || Entrée pas encore confirmée
We recognise your ticket, but your entry hasn’t reached our system yet. Pay at a pay station or at the exit. || Nous reconnaissons votre billet, mais votre entrée n’est pas encore dans notre système. Payez à une borne ou à la sortie.
No charge yet || Aucuns frais pour l’instant
Leave by {x} and you pay nothing. Scan your ticket at the exit. || Sortez avant {x} et vous ne paierez rien. Balayez votre billet à la sortie.
Covered by your pass || Couvert par votre laissez-passer
Scan your ticket or pass at the exit. || Balayez votre billet ou votre laissez-passer à la sortie.
Show my pass || Afficher mon laissez-passer
Paid. Leave by {x} || Payé. Sortez avant {x}
No extra charge. Your exit is still valid. || Aucuns frais supplémentaires. Votre sortie est toujours valide.
You still need to scan your ticket or exit pass at the gate. || Vous devez encore balayer votre billet ou votre laissez-passer de sortie à la barrière.
Show exit pass || Afficher le laissez-passer de sortie
We can’t calculate your fee online || Nous ne pouvons pas calculer vos frais en ligne
Pay at a pay station or the exit, or call for help. || Payez à une borne ou à la sortie, ou appelez pour obtenir de l’aide.
More time has passed || Du temps s’est ajouté
You’ve paid {x}. Only the extra time is due. || Vous avez payé {x}. Seul le temps supplémentaire est dû.
Pay {x} || Payer {x}
Your payment was declined || Votre paiement a été refusé
Payment cancelled || Paiement annulé
You haven’t been charged. Try again, or pay at a pay station or the exit. || Rien ne vous a été facturé. Réessayez, ou payez à une borne ou à la sortie.
The amount changed from {a} to {b} because more time has passed. || Le montant est passé de {a} à {b}, car du temps s’est ajouté.
Your pass is no longer active || Votre laissez-passer n’est plus actif
Your parking has been recalculated. Contact the parking office with questions. || Vos frais ont été recalculés. Pour toute question, communiquez avec le bureau du stationnement.
Your earlier exit pass is no longer valid || Votre laissez-passer de sortie précédent n’est plus valide
A payment for this parking was refunded, so the amount has been recalculated. || Un paiement pour ce stationnement a été remboursé. Le montant a donc été recalculé.
Estimate || Estimation
Your exit time was extended because of congestion. || Votre délai de sortie a été prolongé en raison de la congestion.
Online payment is temporarily unavailable || Le paiement en ligne est temporairement indisponible
Online payment is temporarily unavailable. Pay at a pay station or the exit, or ask for help. || Le paiement en ligne est temporairement indisponible. Payez à une borne ou à la sortie, ou demandez de l’aide.
Pay at a pay station or the exit, or ask for help. || Payez à une borne ou à la sortie, ou demandez de l’aide.
Facility || Stationnement
Facilities || Stationnements
Entered || Entrée
Time parked || Durée
Ticket || Billet
How this is calculated || Détail du calcul
Staying longer? See patient passes || Vous restez plus longtemps? Voir les laissez-passer patients
Find another ticket || Trouver un autre billet
{n} min left || {n} min restantes
You’re in the free period, so there’s no charge yet. || Vous êtes dans la période gratuite. Il n’y a donc pas encore de frais.
Day {n} || Jour {n}
{n} × {r} from {x} || {n} × {r} à partir de : {x}
Daily maximum reached || Maximum quotidien atteint
Subtotal || Sous-total
Tax || Taxe
Total || Total
Adjusted by the hospital || Ajustement par l’hôpital
Already paid || Déjà payé
Rate version {n}, set when you entered. || Version {n} du tarif, fixée à votre entrée.
This parking is already covered by a pass. || Ce stationnement est déjà couvert par un laissez-passer.
Patient passes || Laissez-passer patients
Your parking so far costs {x}. || Votre stationnement coûte {x} jusqu’à présent.
This stay only || Ce séjour seulement
{n} days, use any time for a year || {n} jours, utilisables en tout temps pendant un an
Works at || Valide à
Choose this pass || Choisir ce laissez-passer
Enter an email address or a 10-digit mobile number. || Entrez une adresse courriel ou un numéro de cellulaire à 10 chiffres.
Confirm we can send the receipt. || Confirmez que nous pouvons envoyer le reçu.
Read and accept the pass terms. || Lisez et acceptez les conditions du laissez-passer.
Review your pass || Vérifiez votre laissez-passer
Review your payment || Vérifiez votre paiement
Parking so far without a pass || Stationnement jusqu’à présent, sans laissez-passer
To pay now || À payer maintenant
Price held until {x}. After paying, you have {n} minutes to leave. || Prix garanti jusqu’à {x}. Après le paiement, vous avez {n} minutes pour sortir.
Your pass starts from when you entered || Votre laissez-passer commence à votre entrée
Your pass starts when you buy it || Votre laissez-passer commence à l’achat
Your parking details were updated || Les détails de votre stationnement ont été mis à jour
Accept {x} || Accepter {x}
The amount changed from {a} to {b}. || Le montant est passé de {a} à {b}.
The amount changed. Review the new amount. || Le montant a changé. Vérifiez le nouveau montant.
Email or mobile for your receipt (optional) || Courriel ou cellulaire pour votre reçu (facultatif)
Send my receipt here. It’s used only for this receipt. || Envoyer mon reçu ici. Cette coordonnée ne sert qu’à ce reçu.
I’ve read and accept the pass terms. || J’ai lu et j’accepte les conditions du laissez-passer.
Pay {x} securely || Payer {x} en toute sécurité
You’ll pay on the Moneris page. We never see your card details. || Vous paierez sur la page de Moneris. Nous ne voyons jamais les données de votre carte.
Secure payment || Paiement sécurisé
This page stands in for Moneris checkout. Choose what happens next. || Cette page remplace celle de Moneris pour la démo. Choisissez la suite.
Demo: Moneris checkout || Démo : page de paiement Moneris
Approve the payment || Approuver le paiement
Decline it || Le refuser
Cancel and go back || Annuler et revenir
Give no answer || Ne pas répondre
Leave without finishing || Quitter sans terminer
Confirming your payment || Confirmation de votre paiement
This is taking longer than usual. Please don’t pay again. It’s safe to leave this page, and we’ll update it. || C’est plus long que d’habitude. Ne payez pas de nouveau. Vous pouvez quitter cette page : elle sera mise à jour.
Please wait. This usually takes a few seconds. Don’t pay again. || Veuillez patienter quelques secondes. Ne payez pas de nouveau.
A payment for this parking is already in progress. Please wait. || Un paiement est déjà en cours pour ce stationnement. Veuillez patienter.
Amount || Montant
Started || Début
Return to payment || Revenir au paiement
Cancel this payment || Annuler ce paiement
Demo: Moneris answers || Démo : réponse de Moneris
Exit pass || Laissez-passer de sortie
Exit pass code || Code du laissez-passer de sortie
Valid until {x} || Valide jusqu’à {x}
Hold this up to the exit scanner. Turn up your screen brightness. It also works without a signal once it’s loaded, so take a screenshot now. || Présentez ce code au lecteur de la sortie et augmentez la luminosité de l’écran. Une fois chargé, il fonctionne sans réseau : faites une capture d’écran maintenant.
This exit pass has been used || Ce laissez-passer de sortie a été utilisé
This exit pass is no longer valid || Ce laissez-passer de sortie n’est plus valide
This exit pass has expired || Ce laissez-passer de sortie est expiré
Pay the extra amount to get a new one. || Payez le supplément pour en obtenir un nouveau.
Receipt reference || Référence du reçu
It’s in the email or text message we sent you. || Elle se trouve dans le courriel ou le texto que nous vous avons envoyé.
Show receipt || Afficher le reçu
We couldn’t find this receipt. || Nous n’avons pas trouvé ce reçu.
Receipt || Reçu
Refunded {x} on {d} || {x} remboursés le {d}
Tax included || Taxe incluse
Hospital || Hôpital
Date || Date
Method || Mode de paiement
Card || Carte
This card payment was accepted offline. It’s provisional until the bank confirms it. || Ce paiement par carte a été accepté hors ligne. Il est provisoire jusqu’à sa confirmation par la banque.
Print or save as PDF || Imprimer ou enregistrer en PDF
Download || Télécharger
Email || Courriel
Text || Texto
Email or mobile number || Courriel ou numéro de cellulaire
Send receipt || Envoyer le reçu
Pass reference || Référence du laissez-passer
Printed on your pass, or in the link on your receipt || Imprimée sur votre laissez-passer ou dans le lien de votre reçu
Demo: scan a pass || Démo : balayer un laissez-passer
We couldn’t find this pass. || Nous n’avons pas trouvé ce laissez-passer.
This pass has been replaced. || Ce laissez-passer a été remplacé.
Use your new pass, or call {x}. || Utilisez votre nouveau laissez-passer ou appelez au {x}.
Pass code || Code du laissez-passer
Your pass needs a review by the hospital || Votre laissez-passer doit être vérifié par l’hôpital
This pass can’t be used || Ce laissez-passer ne peut pas être utilisé
Call the parking office on {x}. || Appelez le bureau du stationnement au {x}.
Days left || Jours restants
{a} of {b} || {a} sur {b}
Valid until || Valide jusqu’au
Where it works || Stationnements admissibles
Status now || État actuel
In use at {x} since {y} || En cours d’utilisation à {x} depuis : {y}
Not in use || Non utilisé en ce moment
Next time, scan this pass at the entry instead of taking a ticket. Today’s ticket is already covered. || La prochaine fois, balayez ce laissez-passer à l’entrée au lieu de prendre un billet. Le billet d’aujourd’hui est déjà couvert.
Days used || Jours utilisés
Lost your pass? Only the parking office can replace it. || Laissez-passer perdu? Seul le bureau du stationnement peut le remplacer.
Lost your ticket? || Billet perdu?
Press Help at the gate or go to the parking office. Lost tickets can’t be fixed online. || Appuyez sur Aide à la barrière ou allez au bureau du stationnement. Un billet perdu ne peut pas être traité en ligne.
No phone or card? || Pas de téléphone ni de carte?
Press Help at the gate. Staff will explain your options. We don’t take cash. || Appuyez sur Aide à la barrière. Le personnel vous expliquera vos options. Nous n’acceptons pas l’argent comptant.
Payment still confirming? || Paiement toujours en cours de confirmation?
Please don’t pay again. Check this page in a few minutes, or press Help at the exit. || Ne payez pas de nouveau. Consultez cette page dans quelques minutes ou appuyez sur Aide à la sortie.
The gate didn’t open after you paid? || La barrière ne s’est pas ouverte après le paiement?
Your payment is saved. Don’t pay again. Press Help at the gate. || Votre paiement est enregistré. Ne payez pas de nouveau. Appuyez sur Aide à la barrière.
Need accessibility help? || Besoin d’aide en matière d’accessibilité?
Press Help at any gate or pay station, or call the parking office. || Appuyez sur Aide à une barrière ou à une borne, ou appelez le bureau du stationnement.
Question about a charge? || Une question sur des frais?
Call the parking office and have your receipt reference ready. || Appelez le bureau du stationnement et ayez la référence de votre reçu en main.
Car parks are open 24 hours a day. You can also press Help at any gate or pay station. || Les stationnements sont ouverts 24 heures sur 24. Vous pouvez aussi appuyer sur Aide à une barrière ou à une borne.
Cameras may read your licence plate to match your vehicle to your ticket. The hospital sets how long plates and records are kept. || Des caméras peuvent lire votre plaque pour associer votre véhicule à votre billet. L’hôpital fixe la durée de conservation des plaques et des dossiers.
This site uses only the cookies it needs: your ticket and your language. It has no tracking cookies. || Ce site utilise uniquement les témoins nécessaires : votre billet et votre langue. Il n’utilise aucun témoin de suivi.
This site is designed to meet WCAG 2.1 AA. If something doesn’t work for you, call the parking office. || Ce site est conçu pour respecter les WCAG 2.1 AA. Si quelque chose ne fonctionne pas pour vous, appelez le bureau du stationnement.
Demo: choose a device || Démo : choisissez un appareil
Device || Appareil
entry || entrée
exit || sortie
kiosk || borne de paiement
attended || guichet
New device (set up) || Nouvel appareil (configuration)
Emergency: the gate is open || Urgence : la barrière est ouverte
Drive forward slowly and follow staff directions. || Avancez lentement et suivez les consignes du personnel.
A staff member is helping you || Un membre du personnel vous aide
Please wait in your vehicle. || Veuillez attendre dans votre véhicule.
Staff || Personnel
Staff sign-in || Connexion du personnel
Closed to new entries || Fermé aux nouvelles entrées
Please follow the signs to other parking. || Suivez les panneaux vers un autre stationnement.
This car park is full || Ce stationnement est complet
Please follow the signs to other parking. Have a pass or permit? Scan it. || Suivez les panneaux vers un autre stationnement. Vous avez un laissez-passer ou un permis? Balayez-le.
This lane is briefly unavailable || Cette voie est brièvement indisponible
Please use another lane or press Help. || Utilisez une autre voie ou appuyez sur Aide.
Out of service || Hors service
Please use another lane or pay station, or press Help. || Utilisez une autre voie ou une autre borne, ou appuyez sur Aide.
Press Help at any gate, or call the parking office. || Appuyez sur Aide à une barrière ou appelez le bureau du stationnement.
Calling for help || Appel en cours
Please stay with your vehicle. || Veuillez rester près de votre véhicule.
Connected || Connecté
Speak toward the machine. || Parlez en direction de l’appareil.
The intercom isn’t available || L’interphone n’est pas disponible
Call the number below, or go to the parking office. || Appelez au numéro ci-dessous ou allez au bureau du stationnement.
End call || Terminer l’appel
Checking saved data || Vérification des données enregistrées
Checking settings and keys || Vérification des paramètres et des clés
Recovering unfinished work || Reprise des opérations inachevées
Connecting equipment || Connexion de l’équipement
Connecting || Connexion
Starting offline || Démarrage hors ligne
Starting up || Démarrage
Car arrives || La voiture arrive
Scan || Balayer
Car backs away || La voiture recule
Take the ticket || Prendre le billet
Leave without taking it || Partir sans le prendre
Drive through || Passez
Back out || Reculer
Back up || Reculer
Sensors unclear || Capteurs incertains
Printing your ticket || Impression de votre billet
Please wait. || Veuillez patienter.
Take your ticket || Prenez votre billet
Keep it with you to pay and exit. || Gardez-le pour payer et sortir.
The gate isn’t opening || La barrière ne s’ouvre pas
Press Help. Staff will come to you. || Appuyez sur Aide. Le personnel viendra vous voir.
Permit accepted || Permis accepté
Pass accepted || Laissez-passer accepté
Please proceed slowly. || Avancez lentement.
You can take a ticket or press Help. || Vous pouvez prendre un billet ou appuyer sur Aide.
Take a ticket instead || Prendre plutôt un billet
The ticket machine is unavailable || Le distributeur de billets est indisponible
Have a pass or permit? Scan it. If not, press Help. || Vous avez un laissez-passer ou un permis? Balayez-le. Sinon, appuyez sur Aide.
Please drive up to the machine || Avancez jusqu’à l’appareil
Welcome to {x} || Bienvenue : {x}
Drive forward to take a ticket. || Avancez pour prendre un billet.
{n} spaces available || {n} places disponibles
Take a ticket || Prendre un billet
Press the button for your ticket || Appuyez sur le bouton pour obtenir votre billet
Have a pass or staff permit? Scan it here. || Vous avez un laissez-passer ou un permis du personnel? Balayez-le ici.
This permit is no longer valid. || Ce permis n’est plus valide.
This permit has expired. || Ce permis est expiré.
This permit is already in use. || Ce permis est déjà utilisé.
This pass is no longer valid. || Ce laissez-passer n’est plus valide.
This pass has expired. || Ce laissez-passer est expiré.
This pass is already in use. || Ce laissez-passer est déjà utilisé.
No days left on this pass. || Il ne reste aucun jour sur ce laissez-passer.
Not valid at this parking. || Non valide à ce stationnement.
This vehicle isn’t registered on the permit. || Ce véhicule n’est pas inscrit sur le permis.
This code isn’t for entry. || Ce code ne sert pas à l’entrée.
We couldn’t read this code. Try again or take a ticket. || Nous n’avons pas pu lire ce code. Réessayez ou prenez un billet.
We couldn’t read this ticket. Try again. || Nous n’avons pas pu lire ce billet. Réessayez.
This ticket is for {x}. || Ce billet est pour : {x}.
This ticket has already been used. || Ce billet a déjà été utilisé.
This ticket has already been used to exit. || Ce billet a déjà servi à sortir.
This ticket has already been settled. || Ce billet a déjà été réglé.
This ticket isn’t active. || Ce billet n’est pas actif.
This exit pass is no longer valid. || Ce laissez-passer de sortie n’est plus valide.
This exit pass was replaced. Use your newest one. || Ce laissez-passer de sortie a été remplacé. Utilisez le plus récent.
We can’t calculate your fee here. || Nous ne pouvons pas calculer vos frais ici.
Please scan your ticket. Lost it? Press Help. || Balayez votre billet. Billet perdu? Appuyez sur Aide.
This ticket is being used at another exit. || Ce billet est utilisé à une autre sortie.
This ticket is being reviewed. Press Help. || Ce billet est en cours de vérification. Appuyez sur Aide.
This isn’t linked to a parked vehicle. || Ce code n’est lié à aucun véhicule stationné.
A payment is in progress for this ticket. Please wait. || Un paiement est en cours pour ce billet. Veuillez patienter.
We can’t take payment for this parking now. Press Help. || Nous ne pouvons pas accepter le paiement pour ce stationnement. Appuyez sur Aide.
More time has passed. Pay the extra amount first. || Du temps s’est ajouté. Payez d’abord le supplément.
There’s no exit pass for this ticket. || Il n’y a pas de laissez-passer de sortie pour ce billet.
This parking has ended. || Ce stationnement est terminé.
Card payment isn’t available here. || Le paiement par carte n’est pas offert ici.
This amount is over the offline card limit. || Ce montant dépasse la limite des paiements par carte hors ligne.
Second car follows || Une deuxième voiture suit
Tap card: approved || Carte approuvée
No answer || Aucune réponse
Car leaves || La voiture sort
Unreadable code || Code illisible
Your payment is saved. Please don’t pay again. Help is on the way. || Votre paiement est enregistré. Ne payez pas de nouveau. De l’aide est en route.
Try the gate again || Réessayer la barrière
Thank you. Drive through || Merci. Vous pouvez passer
Goodbye || Au revoir
Extra time || Temps supplémentaire
Pay with a card or phone at the terminal. || Payez par carte ou avec votre téléphone au terminal.
Pay online by scanning your ticket with your phone, or at a pay station. || Balayez votre billet avec votre téléphone pour payer en ligne, ou payez à une borne.
I’ve paid. Check again || J’ai payé. Vérifier de nouveau
Still confirming your payment || Votre paiement est toujours en cours de confirmation
A payment is in progress || Un paiement est en cours
Follow the steps on the terminal || Suivez les étapes sur le terminal
Please wait. Please don’t pay again. || Veuillez patienter. Ne payez pas de nouveau.
Tap, insert or use your phone. || Approchez ou insérez votre carte, ou utilisez votre téléphone.
Your payment didn’t go through || Votre paiement n’a pas fonctionné
You haven’t been charged. || Rien ne vous a été facturé.
Try your paper ticket, or press Help. || Essayez votre billet papier ou appuyez sur Aide.
Scan again, or press Help. || Balayez de nouveau ou appuyez sur Aide.
Start over || Recommencer
Scan your ticket || Balayez votre billet
You can also scan an exit pass, patient pass or staff permit. || Vous pouvez aussi balayer un laissez-passer de sortie, un laissez-passer patient ou un permis du personnel.
This gate isn’t working. Use another exit if you can. || Cette barrière ne fonctionne pas. Utilisez une autre sortie si possible.
Lost your ticket? Press Help. || Billet perdu? Appuyez sur Aide.
Scan your ticket to pay || Balayez votre billet pour payer
Hold the code under the scanner. || Placez le code sous le lecteur.
Buy a patient pass || Acheter un laissez-passer patient
Reprint an exit pass || Réimprimer un laissez-passer de sortie
You need an active ticket to buy a pass. || Il faut un billet actif pour acheter un laissez-passer.
We’ll print your exit pass again. You won’t be charged. || Nous réimprimerons votre laissez-passer de sortie sans frais.
See what’s due || Voir le montant dû
Entered {a}. Parked for {b}. || Entrée : {a}. Durée : {b}.
We can’t print an exit pass now. You can still pay and use your ticket at the exit. || Nous ne pouvons pas imprimer de laissez-passer de sortie. Vous pouvez quand même payer et utiliser votre billet à la sortie.
Card payment isn’t available here. Pay online by scanning your ticket with your phone, or at the exit. || Le paiement par carte n’est pas offert ici. Balayez votre billet avec votre téléphone pour payer en ligne, ou payez à la sortie.
No payment needed || Aucun paiement requis
Covered by your pass or permit || Couvert par votre laissez-passer ou votre permis
This ticket is already paid || Ce billet est déjà payé
Leave by {x}. || Sortez avant {x}.
Exit by {x}. || Sortez avant {x}.
Scan your ticket at the exit. || Balayez votre billet à la sortie.
Print exit pass || Imprimer le laissez-passer de sortie
No passes are available here. || Aucun laissez-passer n’est offert ici.
Take your exit pass || Prenez votre laissez-passer de sortie
Paid. Take your exit pass and receipt || Payé. Prenez votre laissez-passer de sortie et votre reçu
Scan it at the exit by {x}. || Balayez-le à la sortie avant {x}.
Take your pass and receipt || Prenez votre laissez-passer et votre reçu
Today is covered. Next time, scan this pass at the entry. || Aujourd’hui est couvert. La prochaine fois, balayez ce laissez-passer à l’entrée.
We couldn’t print your exit pass || Nous n’avons pas pu imprimer votre laissez-passer de sortie
Your payment is saved, but we couldn’t print || Votre paiement est enregistré, mais l’impression a échoué
Please don’t pay again. Your ticket will still work at the exit. || Ne payez pas de nouveau. Votre billet fonctionnera à la sortie.
Try printing again || Réessayer l’impression
Do you need more time? || Avez-vous besoin de plus de temps?
This screen will clear soon. || Cet écran sera bientôt réinitialisé.
I need more time || J’ai besoin de plus de temps
Permit || Permis
Pass || Laissez-passer
Plate || Plaque
Hospital Admin || Administration de l’hôpital
Parking Manager || Responsable du stationnement
Finance Manager || Responsable des finances
Parking Operator || Préposé au stationnement
Security Officer || Agent de sécurité
Auditor || Auditeur
Super Admin || Super administrateur
Operations Manager || Responsable des opérations
Technical Support || Soutien technique
MediGate Finance || Finances MediGate
Platform || Plateforme
Home || Accueil
Live parking || Stationnement en direct
Alerts || Alertes
Parking records || Dossiers de stationnement
Gates and emergency || Barrières et urgence
Long stays || Séjours prolongés
Exit time extensions || Prolongations de sortie
Money || Finances
Payments || Paiements
Refunds || Remboursements
Chargebacks || Rétrofacturations
Reconciliation || Rapprochement
Exceptions || Exceptions
Sync conflicts || Conflits de synchronisation
Passes and permits || Laissez-passer et permis
Pass types || Types de laissez-passer
Passes sold || Laissez-passer vendus
Staff permits || Permis du personnel
Setup || Configuration
Setup guide || Guide de configuration
Tariffs || Tarifs
Devices || Appareils
Users and roles || Utilisateurs et rôles
MediGate requests || Demandes de MediGate
Hospital settings || Paramètres de l’hôpital
Privacy and records || Confidentialité et dossiers
Occupancy API || API d’occupation
Records || Dossiers
Reports || Rapports
This gate isn’t working || Cette barrière ne fonctionne pas
Please use another exit, or press Help. || Veuillez utiliser une autre sortie ou appuyer sur Aide.
Not available right now || Indisponible pour le moment
Overrides, unpaid and emergency || Dérogations, impayés et urgences
Revenue by facility || Revenus par stationnement
Net revenue by hospital || Revenus nets par hôpital
Audit log || Journal d’audit
My profile || Mon profil
Hospitals || Hôpitaux
All devices || Tous les appareils
Support requests || Demandes de soutien
Sync retry || Nouvel essai de synchronisation
App releases || Versions de l’application
Signing keys || Clés de signature
Oversight || Supervision
Data access || Accès aux données
Service health || État des services
MediGate users || Utilisateurs MediGate
Platform settings || Paramètres de la plateforme
All facilities || Tous les stationnements
All my facilities || Tous mes stationnements
Waiting for you || À traiter
Nothing is waiting for you. || Vous n’avez rien à traiter.
Facilities now || Stationnements en ce moment
Good to see you, {x} || Bonjour, {x}
Updated {x} || Mis à jour : {x}
Status || État
When || Date et heure
Spaces || Places
New entries || Nouvelles entrées
{a} of {b} online || {a} sur {b} en ligne
of {n} spaces free || de {n} places libres
History || Historique
Details || Détails
Name || Nom
Roles || Rôles
Language || Langue
Emergency release || Ouverture d’urgence
You don’t have access to this || Vous n’avez pas accès à cette page
Your role doesn’t include this page. || Votre rôle ne comprend pas cette page.
Go to home || Aller à l’accueil
Ticket issued || Billet émis
Entry passage confirmed || Entrée confirmée
Exit passage confirmed || Sortie confirmée
Payment started || Paiement commencé
Payment confirmed || Paiement confirmé
Payment declined || Paiement refusé
Visitor || Visiteur
System || Système
Demo: hardware || Démo : équipement
Faults and connection || Pannes et connexion
Code to scan || Code à balayer
Old pass || Ancien laissez-passer
Go offline || Passer hors ligne
Reconnect || Reconnecter
Break {x} || Mettre en panne : {x}
Fix {x} || Réparer : {x}
Restart device || Redémarrer l’appareil
Car enters || La voiture entre
Set up this device || Configurer cet appareil
Get started || Commencer
Enter the activation code || Entrez le code d’activation
Activation code || Code d’activation
From your Hospital Admin. It works once. || Fourni par l’administration de l’hôpital. Il fonctionne une seule fois.
Is this the right device? || Est-ce le bon appareil?
Mode || Mode
Not this device || Ce n’est pas cet appareil
Yes, activate it || Oui, l’activer
If it’s not the right one, the code still works. || Si ce n’est pas le bon, le code reste valide.
Check the equipment || Vérifiez l’équipement
Test || Tester
The lane is clear, so the barrier can be tested. || La voie est libre : la barrière peut être testée.
Finish setup || Terminer la configuration
App version || Version de l’application
Windows check || Vérification de Windows
Supported || Compatible
Connection || Connexion
Loading || Chargement
Parking at {x} || Stationnement : {x}
Security code || Code de sécurité
Printed on your pass || Imprimée sur votre laissez-passer
Printed under the code on your pass. For your security, we need both. || Imprimé sous le code de votre laissez-passer. Pour votre sécurité, les deux sont requis.
Download PDF || Télécharger le PDF
Print || Imprimer
Larger text || Texte plus grand
High contrast || Contraste élevé
Checking your ticket || Vérification de votre billet
Keep your ticket. Staff have been told. || Gardez votre billet. Le personnel a été avisé.
Not the ticket you’re following ({x}) || Ce n’est pas le billet suivi ({x})
Filters || Filtres
Flags || Indicateurs
Payment || Paiement
Exit || Sortie
Reason type || Type de motif
Choose || Choisir
Choose a reason type. || Choisissez un type de motif.
Visitor request || Demande d’un visiteur
Equipment problem || Problème d’équipement
Incorrect record || Dossier inexact
Safety or security || Sécurité
Hospital policy || Politique de l’hôpital
Other || Autre
Reload and review || Recharger et vérifier
This record was updated || Ce dossier a été mis à jour
Check the new values above, then confirm again. || Vérifiez les nouvelles valeurs ci-dessus, puis confirmez de nouveau.
Emergency release: {x} || Ouverture d’urgence : {x}
Reset gates: {x} || Rétablir les barrières : {x}
Every gate at {x} || Toutes les barrières : {x}
Gates || Barrières
Sign in without typing || Se connecter sans rien saisir
This person can’t sign in. || Cette personne ne peut pas se connecter.
ch.web || Web
ch.kiosk || Borne
ch.exit || Sortie
ch.attended || Guichet
req.restart || Redémarrer l’appareil
req.update || Mettre l’appareil à jour
req.replace || Remplacer l’appareil
req.logs || Télécharger le journal
req.revoke || Révoquer l’appareil
req.register || Inscrire un nouvel appareil
msg.receipt || Reçu
msg.invite || Invitation
msg.alert || Alerte
`;
export const fr = Object.fromEntries(TEXT.trim().split('\n').map((l) => l.split(' || ')));
// Short keys that need an English label too.
export const en = {
  'ch.web': 'Web', 'ch.kiosk': 'Pay station', 'ch.exit': 'Exit', 'ch.attended': 'Parking office', 'req.restart': 'Restart device', 'req.update': 'Update device', 'req.replace': 'Replace device', 'req.logs': 'Download log',
  'req.revoke': 'Revoke device', 'req.register': 'Register a new device', 'msg.receipt': 'Receipt', 'msg.invite': 'Invitation', 'msg.alert': 'Alert',
  entry: 'Entry', exit: 'Exit', kiosk: 'Pay station', attended: 'Parking office',
};
