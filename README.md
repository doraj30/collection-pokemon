# Ma Collection Pokémon 🎴

Site web en français pour répertorier ta collection Pokémon : **cartes à l'unité** et **produits scellés** (boosters, ETB, Booster Box…), avec **moyenne des prix de vente** et suivi de ton investissement.

## Fonctionnalités

- 🔎 **Recherche de cartes** via l'API publique [pokemontcg.io](https://pokemontcg.io) (toutes les sets, y compris français) : la carte est ajoutée avec son image, son set et son **prix automatique** (moyenne Cardmarket `trendPrice` en €, sinon marché TCGPlayer).
- 📈 **Moyenne des prix de vente** : pour chaque objet, le site combine le prix automatique (Cardmarket/TCGPlayer) et **tes prix observés** sur **eBay**, **Vinted** et **Cardmarket**, puis calcule la moyenne.
- 💰 **Prix d'achat** : renseigne le prix payé (à l'unité) et la date d'achat ; le site calcule la valeur totale, l'investissement et la **plus/moins-value**.
- 📦 **Produits scellés** : ajout manuel (pas de base de prix automatique pour le scellé) avec prix marché et source.
- 🔄 **Actualisation des prix** : par carte ou toutes d'un coup (les prix Cardmarket/TCGPlayer sont mis à jour quotidiennement par l'API).
- 💾 **Sauvegarde locale** (localStorage) + **export/import JSON** pour sauvegarder ou transférer ta collection.

## Lancer le site

Aucun build, aucune dépendance. Deux options :

```bash
# Option 1 : ouvrir directement
ouvrir index.html dans ton navigateur

# Option 2 (recommandé) : petit serveur local
python3 -m http.server 8080
# puis http://localhost:8080
```

## Déployer gratuitement

- **GitHub Pages** : `Settings → Pages → Deploy from branch` sur la branche contenant ces fichiers, le site est en ligne en 1 minute.
- Fonctionne aussi sur Netlify / Vercel (drag & drop du dossier).

## Notes sur les prix

| Source | Type | Fréquence de mise à jour |
|---|---|---|
| Cardmarket | Automatique (moyenne des ventes, en €) | Quotidienne |
| TCGPlayer | Automatique (prix marché, en $) | Quotidienne |
| eBay / Vinted / Cardmarket | Manuel : tu ajoutes les ventes que tu observes | En temps réel selon tes saisies |

Les produits scellés ne sont pas couverts par l'API : saisis les prix que tu constates, la moyenne se calcule automatiquement.
