# Changelog

## 0.6.1
- Correction : images des caméras et photos des personnes absentes quand la résolution DNS IPv6 est lente (connexions à Netatmo en IPv4)
- Délai de connexion du relais porté de 5 à 10 secondes

## 0.6
- Documentation : captures des widgets dans le README (données de démonstration)
- Aucun changement de fonctionnement du plugin

## 0.5
- Home + Security (facultatif) : caméras, sonnette, détecteurs de fumée et de CO, capteurs d'ouverture, sirène, présence des personnes
- Catégories Jeedom attribuées automatiquement (une seule fois, un choix manuel est conservé)
- Widget météo (PC et mobile) : température avec min/max et tendance, jauges humidité/CO2/bruit, pression, boussole du vent, cumul de pluie
- Widget chauffage (PC et mobile) : cadran de thermostat avec réglage +/-, fil pilote, climatisation et modes de la maison
- Climatisation (Smart AC Controller) par pièce : température, humidité, consigne, ventilation ; nouveaux droits read_clim / write_clim, relancer la connexion à Netatmo
- Chauffage fil pilote : mode de la pièce (Confort, Eco, Hors-gel, Arrêt) pour les radiateurs sur sortie de câble
- Page du plugin : équipements regroupés par application, avec une icône par type d'appareil
- Caméra intérieure Advance (NPC), sans le direct ; nouveaux droits camerapro, relancer la connexion à Netatmo
- Widget caméra : image rafraîchie toutes les 5 secondes, direct vidéo, surveillance, éclairage et dernier événement
- Fenêtre des 15 derniers événements des caméras (vignettes, image en grand au clic) et des détecteurs
- Liste des événements complétée par type d'appareil toutes les 30 minutes
- Widget État Netatmo : disponibilité, dernière actualisation, échecs et dernière erreur
- Widgets éclairage (variateur) et volet (position) Home + Control
- Widgets ventilation, capteur d'ouverture et sirène
- Widget sonnette : image, dernier appel, événements (sans le direct)
- Widget prise Home + Control : état, puissance, marche/arrêt avec confirmation de l'extinction
- Widget Personnes : photo de chaque personne, présente ou absente, dernier passage
- Widget détecteur de fumée et de CO : alarme (« Aucune alarme reçue », en gris tant qu'aucun événement n'est arrivé), dernière communication, qualité du Wi-Fi, événements
- Caméras : images, vignettes et direct relayés par Jeedom, l'adresse de la caméra n'est plus envoyée au navigateur
- Caméras : direct vidéo au clic (relayé par Jeedom, hls.js 1.5.17 inclus)
- Licence : AGPL v3 (fichier LICENSE) ; README ajouté et documentation mise à jour
- Correction : climatisation arrêtée par le planning, la dernière consigne n'est plus affichée comme active
- Correction : « Joignable » est renseigné pour les appareils Home + Security
- Correction : erreur SQL « Unknown column warnings » à la création d'un équipement
- Nouveaux droits demandés si Home + Security est coché : relancer la connexion à Netatmo

## 0.4
- Équipement « État Netatmo », alerte après 3 échecs, essais espacés
- Chaque maison est actualisée indépendamment

## 0.3
- Appareils Home + Control (prises, éclairages, variateurs, volets, ventilation, compteurs)
- Nouveaux droits demandés : relancer la connexion à Netatmo

## 0.2
- Bouton « Se connecter avec Netatmo »

## 0.1
- Première version
