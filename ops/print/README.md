## Surveillance locale du collecteur Print

Sur le mini-PC Ubuntu, dans une session graphique du compte qui collecte les messages, vérifier que notify-send est installé et que le chemin DB dans monitor.py correspond à la base du collecteur. Depuis ce dossier, sans sudo, exécuter les commandes suivantes.

```sh
python3 -B -m unittest discover
install -Dm700 monitor.py ~/.local/lib/orbivia-print/monitor.py
mkdir -p ~/.config/systemd/user
install -m600 orbivia-print-watch.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now orbivia-print-watch.timer
systemctl --user start orbivia-print-watch.service
journalctl --user -u orbivia-print-watch.service -n 10
```

La première notification inclut les messages déjà enregistrés. Les suivantes regroupent les nouveaux messages, les incidents et les rétablissements. Le contrôle utilise les métadonnées systemd et les compteurs SQLite en lecture seule. Aucun envoi de devis. Le journal reste consultable si la notification échoue. La surveillance locale dépend du gestionnaire de session utilisateur et ne détecte pas une panne complète du PC. Après remplacement de la base, réinitialiser le curseur en renommant ~/.local/state/orbivia-print/monitor.json.

Pour désactiver la surveillance, utiliser `systemctl --user disable --now orbivia-print-watch.timer`. Le collecteur reste indépendant.
