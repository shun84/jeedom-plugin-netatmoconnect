# Netatmo Connect

<img src="plugin_info/netatmoconnect_icon.png" alt="Icône du plugin Netatmo Connect" width="96">

Plugin [Jeedom](https://www.jeedom.com) pour les appareils Netatmo et Legrand « with Netatmo » : météo, qualité de l'air, chauffage, climatisation, Home + Control et Home + Security. Il utilise l'[API officielle Netatmo](https://dev.netatmo.com) et fournit des widgets pour PC et mobile.

**Version 0.6.1** · Jeedom 4.4 ou supérieur · sans dépendance ni démon

> Projet communautaire, sans lien avec Netatmo, Legrand ou Jeedom.

## Sommaire

- [Aperçu](#aperçu)
- [Appareils pris en charge](#appareils-pris-en-charge)
- [Installation](#installation)
- [Connexion à Netatmo](#connexion-à-netatmo)
- [Utilisation](#utilisation)
- [Limites](#limites)
- [Sécurité](#sécurité)
- [Dépannage](#dépannage)
- [Développement](#développement)
- [Licence](#licence)

## Aperçu

Captures réalisées avec les widgets du plugin et des données de démonstration : noms, mesures et images sont fictifs.

### Chauffage et climatisation

![Widgets thermostat, climatisation, fil pilote et maison](docs/images/chauffage.png)

### Météo

![Widgets extérieur, intérieur, vent et pluie](docs/images/meteo.png)

### Home + Control et État Netatmo

![Widgets prise, compteur, éclairage, ventilation, volet et État Netatmo](docs/images/home-control.png)

### Home + Security

![Widgets caméra, sonnette, détecteur de fumée, personnes et capteur d'ouverture](docs/images/home-security.png)

### Événements d'une caméra

<img src="docs/images/evenements.png" alt="Fenêtre des derniers événements d'une caméra" width="420">

## Appareils pris en charge

Chaque famille possède son propre widget.

| Application | Appareils | Informations | Actions |
|---|---|---|---|
| Météo | Station et modules | température, humidité, CO2, bruit, pression, pluie, vent, batterie | rafraîchir |
| Qualité de l'air | Capteur de qualité de l'air | mesures, indice de santé | rafraîchir |
| Chauffage | Pièce avec thermostat ou vannes | température, consigne, mode, chaudière, fenêtre ouverte | consigne, planning, maximum |
| Chauffage | Pièce en fil pilote (sortie de câble) | mode fil pilote, mode de consigne | Confort, Eco, Hors-gel, Arrêt, planning |
| Chauffage | Maison | mode, planning actif | planning, absent, hors-gel, choix du planning |
| Climatisation | Smart AC Controller, par pièce | température, humidité, consigne, fonctionnement, ventilation | consigne, éteindre, planning |
| Home + Control | Prises, contacteurs, sorties de câble | état, puissance | allumer, éteindre |
| Home + Control | Éclairages et variateurs | état, luminosité | allumer, éteindre, régler |
| Home + Control | Volets | position | ouvrir, stop, fermer, position (si gérée) |
| Home + Control | Ventilation | vitesse, puissance | vitesse 1 ou 2 |
| Home + Control | Compteurs | puissance instantanée | rafraîchir |
| Home + Security | Caméras | image, surveillance, dernier événement, éclairage (extérieure) | direct, surveillance, éclairage |
| Home + Security | Sonnette | image, dernier appel, dernier événement | rafraîchir |
| Home + Security | Détecteurs de fumée et de CO | alarme, dernier événement, batterie | rafraîchir |
| Home + Security | Capteurs d'ouverture, sirène | ouverture, état de la sirène, dernier événement, batterie | rafraîchir |
| Home + Security | Personnes, par maison | photo, présence, dernier passage | rafraîchir |

Les commandes réellement créées dépendent des données que Netatmo fournit pour chaque appareil.

### Niveau de test

- **Testé sur de vrais appareils :** météo, chauffage, fil pilote (sauf Hors-gel), climatisation, prises et compteurs (lecture), caméras, détecteurs (hors déclenchement d'alarme), personnes.
- **Testé uniquement avec des appareils simulés :** widgets éclairage, volet, ventilation, capteur d'ouverture, sirène et sonnette.

## Installation

1. Copier le dossier du plugin dans `/var/www/html/plugins/`, sous le nom exact `netatmoconnect`.
2. Donner les droits au serveur web :

   ```bash
   sudo chown -R www-data:www-data /var/www/html/plugins/netatmoconnect
   ```

3. Dans Jeedom, ouvrir **Plugins > Gestion des plugins** et activer **Netatmo Connect**.

## Connexion à Netatmo

1. Dans la configuration du plugin, copier l'**adresse de retour**.
2. Sur [dev.netatmo.com](https://dev.netatmo.com), créer une application et coller cette adresse dans **redirect URI**.
3. Saisir le **client ID** et le **client secret** dans Jeedom.
4. Cocher les options utiles (tableau ci-dessous), puis **sauvegarder**.
5. Cliquer sur **Se connecter avec Netatmo** et autoriser l'accès.
6. Ouvrir la page du plugin et cliquer sur **Synchroniser**.

| Réglage | Rôle |
|---|---|
| Produits BTicino | Demande les droits Classe 300 EOS et MyHome Server 1. À décocher si Netatmo refuse la connexion. |
| Produits Home + Security | Demande les droits des caméras, de la sonnette et des détecteurs. |
| Nouveau refresh token | Secours, si le bouton de connexion échoue. |
| Durée d'une consigne manuelle | En minutes, 180 par défaut. |

Après avoir changé une case, ou après une mise à jour qui demande de nouveaux droits : sauvegarder, relancer **Se connecter avec Netatmo**, puis **Synchroniser**.

L'adresse de retour dépend de l'adresse utilisée pour ouvrir Jeedom (locale ou externe). Si elle change, mettre à jour l'application Netatmo.

## Utilisation

### Rafraîchissement

| Données | Fréquence |
|---|---|
| Chauffage, climatisation, Home + Control, Home + Security | 5 minutes |
| Météo, qualité de l'air | 10 minutes |
| Complément des listes d'événements | 30 minutes |
| Image des caméras affichées | 5 secondes |
| Image de la sonnette affichée | 10 secondes |

### État Netatmo

Cet équipement surveille l'API : disponibilité, dernière actualisation réussie, échecs consécutifs et dernière erreur.

Après 3 cycles consécutifs en échec, un message est ajouté au centre de messages, puis les essais s'espacent (10, 20 et 30 minutes). Les anciennes valeurs sont conservées et les commandes ne sont pas rejouées.

## Limites

- **Pas d'alerte immédiate :** sans webhook, un événement (fumée, CO, appel, mouvement) arrive avec quelques minutes de retard. **Ne pas compter sur Jeedom comme seule alerte incendie ou CO.**
- **Pas de direct** pour la sonnette ni pour la caméra intérieure Advance (NPC).
- **Non pris en charge :** vidéos enregistrées, scénarios Netatmo, télécommandes sans fil, historique de consommation (kWh).
- **Quotas Netatmo, par utilisateur :** 50 requêtes par 10 secondes et 500 par heure.

## Sécurité

- Le client secret et les jetons sont déclarés à Jeedom comme réglages à chiffrer.
- Les adresses des caméras et des images restent sur le serveur. Le navigateur passe par un relais (`core/php/stream.php`), réservé aux utilisateurs connectés ayant accès à l'équipement.
- La connexion et la synchronisation sont réservées aux administrateurs.
- Ne jamais publier de log contenant un jeton ou l'adresse d'une caméra.

## Dépannage

| Symptôme | Solution |
|---|---|
| « Authentification Netatmo refusée » | Relancer **Se connecter avec Netatmo**. |
| Un appareil n'apparaît pas | Vérifier la case de sa famille, relancer la connexion, puis **Synchroniser**. |
| Widget inchangé après une mise à jour | Recharger la page avec Ctrl+F5. |
| « Image indisponible » sur une caméra | Vérifier que la caméra est joignable et que la surveillance est active. |
| Erreurs 503 ponctuelles | Erreurs côté Netatmo, en général temporaires : attendre le cycle suivant. |

Pour plus de détails, passer les logs `netatmoconnect` en mode debug.

## Développement

```text
netatmoconnect/
├── core/
│   ├── ajax/       appels du navigateur (connexion, synchronisation, événements)
│   ├── class/      logique du plugin et client de l'API Netatmo
│   ├── img/        icônes des équipements
│   └── php/        retour OAuth et relais des caméras
├── desktop/
│   ├── js/         page du plugin et widgets (PC et mobile)
│   └── php/        page du plugin
├── docs/fr_FR/     documentation et changelog
├── docs/images/    captures du README
├── plugin_info/    description, configuration, installation
└── 3rdparty/       hls.js (lecture du direct)
```

- [Documentation](docs/fr_FR/index.md)
- [Journal des versions](docs/fr_FR/changelog.md)

## Licence

[GNU AGPL v3](LICENSE).

[hls.js](https://github.com/video-dev/hls.js) 1.5.17 est inclus sous licence Apache 2.0 : voir [sa licence](3rdparty/hls.js/LICENSE).
