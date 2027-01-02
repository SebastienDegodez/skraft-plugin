# Commander et voir sa facture

En tant que client, je veux commander une quantité d'un article et voir le montant de ma facture,
afin de savoir ce que je vais payer.

## Critères d'acceptation

- AC-1 : commander 3 articles à 5 € crée une commande de 15 €.
- AC-2 : commander 0 article à 5 € est refusé avec la raison « quantity must be at least 1 », et aucune
  commande n'est créée.
- AC-3 : facturer une commande de 15 € donne une facture de 15 € hors taxe, 3 € de TVA (20 %) et
  18 € au total.
- AC-4 : commander 3 articles à 5 € sur la page montre le total de la facture, 18 € ; commander 0
  article à 5 € montre la raison donnée par le service des commandes, « quantity must be at least
  1 », et aucune facture.

## Hors périmètre

- La conservation des commandes et des factures après un redémarrage.
- Le paiement, les comptes, les remises.
