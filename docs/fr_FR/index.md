# Plugin Netatmo Connect

Plugin Jeedom (version 0.6.1) basé sur l'API officielle Netatmo (https://dev.netatmo.com).

## Fonctions

| Famille | Informations | Actions |
|---|---|---|
| Station météo et modules | température, humidité, CO2, bruit, pression, pluie, vent, batterie | rafraîchir |
| Capteur de qualité de l'air | mesures et indice de santé | rafraîchir |
| Chauffage, par pièce | température, consigne, mode, chaudière, fenêtre ouverte | consigne, planning, maximum |
| Climatisation (Smart AC Controller), par pièce | température, humidité, consigne, mode de consigne, fonctionnement (chauffage ou climatisation), ventilation | régler la consigne, éteindre, suivre le planning |
| Chauffage fil pilote (radiateurs sur sortie de câble), par pièce | mode fil pilote (Confort, Eco, Hors-gel, Arrêt), mode de consigne | Confort, Eco, Hors-gel, Arrêt, suivre le planning |
| Chauffage, par maison | mode, planning actif | planning, absent, hors-gel, choix du planning |
| Home + Control : prises et éclairages | état, puissance | allumer, éteindre |
| Home + Control : variateurs | état, luminosité | allumer, éteindre, régler |
| Home + Control : volets | position | ouvrir, fermer, stop, position (si géré) |
| Home + Control : ventilation | vitesse, puissance | vitesse 1 ou 2 |
| Home + Control : compteurs | puissance instantanée | rafraîchir |
| Home + Security : caméras intérieure, intérieure Advance et extérieure | image, surveillance, éclairage (extérieure), dernier événement | direct (sauf intérieure Advance), activer ou désactiver la surveillance, éclairage allumé, éteint ou automatique |
| Home + Security : sonnette | image si disponible, dernier appel, dernier événement | rafraîchir |
| Home + Security : détecteurs de fumée et de CO | alarme, dernier événement, batterie | rafraîchir |
| Home + Security : capteurs d'ouverture, sirène | ouvert, état de la sirène, dernier événement, batterie | rafraîchir |
| Home + Security : personnes, par maison | photo, présence et dernier passage de chaque personne reconnue | rafraîchir |

Home + Security est facultatif : cocher **Produits Home + Security** dans la configuration, sauvegarder puis relancer **Se connecter avec Netatmo**.

Les images et le direct des caméras passent par un relais de Jeedom : la commande **Adresse de la capture** contient l'adresse de ce relais, réservé aux utilisateurs connectés ayant accès à l'équipement, et non celle de la caméra.

La sonnette n'a ni direct ni réponse à l'appel. Le plugin ne demande pas le droit d'écriture `write_doorbell` : ne pas compter sur lui pour changer sa surveillance.

Les événements (mouvement, personne, appel, fumée, CO, ouverture) sont lus toutes les 5 minutes, sans webhook : une alarme peut donc arriver avec quelques minutes de retard. Ne pas compter sur Jeedom comme seule alerte incendie.

Les vidéos, les scénarios, les télécommandes sans fil et l'historique de consommation (kWh) ne sont pas pris en charge.

## Installation

1. Copier le dossier `netatmoconnect` dans `/var/www/html/plugins/` sur la machine Jeedom.
2. Donner les droits au serveur web : `sudo chown -R www-data:www-data /var/www/html/plugins/netatmoconnect`
3. Dans Jeedom, ouvrir **Plugins > Gestion des plugins**, puis activer **Netatmo Connect**.

## Configuration

1. Dans Jeedom, ouvrir la configuration du plugin et copier l'**adresse de retour**.
2. Sur https://dev.netatmo.com, créer une application (« My Apps ») et coller cette adresse dans son champ **redirect URI**.
3. Saisir le **client ID** et le **client secret** dans Jeedom, puis sauvegarder.
4. Cliquer sur **Se connecter avec Netatmo** et autoriser l'accès.
5. Ouvrir la page du plugin et cliquer sur **Synchroniser**.

L'adresse de retour dépend de l'adresse utilisée pour ouvrir Jeedom (locale ou externe). Si elle change, mettre à jour l'application Netatmo.

### Solution de secours

Si la connexion par le bouton échoue, générer un jeton sur la page de l'application avec les droits ci-dessous et coller le **refresh token** dans **Nouveau refresh token**.

| Produits | Droits |
|---|---|
| Toujours | `read_station read_homecoach read_thermostat write_thermostat read_magellan write_magellan read_bubendorff write_bubendorff read_smarther write_smarther read_clim write_clim` |
| Home + Security | `read_camera write_camera access_camera read_presence write_presence access_presence read_doorbell access_doorbell read_smokedetector read_carbonmonoxidedetector read_camerapro write_camerapro access_camerapro` |
| BTicino | `read_mx write_mx read_mhs1 write_mhs1` |

Les jetons doivent être réservés à ce plugin : ils sont renouvelés au fil du temps.

## Rafraîchissement

Chauffage, Home + Control et Home + Security toutes les 5 minutes, météo et qualité de l'air toutes les 10 minutes. Les listes d'événements sont complétées toutes les 30 minutes.

Limites Netatmo par utilisateur : 50 requêtes par 10 secondes et 500 par heure.

## Panne de l'API

L'équipement **État Netatmo** (créé à la première actualisation ou synchronisation) fournit :

- **API disponible** : passe à 0 après 3 cycles d'actualisation consécutifs en échec ;
- **Dernière actualisation réussie** : à utiliser dans un scénario pour détecter des valeurs périmées ;
- **Échecs consécutifs** et **Dernière erreur**.

Au 3e échec, un seul message est ajouté au centre de messages ; un autre signale le rétablissement. Les essais s'espacent ensuite : 10, 20, puis 30 minutes. Si la limite de requêtes est atteinte, l'attente est d'au moins 15 minutes. La reprise peut donc prendre jusqu'à 30 minutes ; la commande **Rafraîchir** force un essai immédiat.

Pendant une panne, les anciennes valeurs sont conservées et les commandes ne sont pas rejouées. Une panne partielle (une seule maison ou famille) est notée dans les logs sans déclencher l'alerte.

## Dépannage

Activer les logs `netatmoconnect` en mode debug ou erreur. En cas d'« Authentification Netatmo refusée », relancer **Se connecter avec Netatmo**.
