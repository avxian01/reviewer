# Rarity System Guide

Edit **only** `js/rarity-config.js` to change the rarity of an existing asset. That file is the central source used by Shop, Inventory, Mailbox, chest displays, and Avatar Catalog/Preview. Reload the page after editing the file.

## Supported rarity values

- `Common`
- `Uncommon`
- `Rare`
- `Epic`
- `Legendary`
- `Mythic`
- `Divine`

For a normal/manual rarity assignment, keep `rarity` and `baseRarity` the same. Example: change Time Freeze to `Legendary` by editing its one entry in `items`:

```js
timefreeze: { rarity: 'Legendary', baseRarity: 'Legendary' }
```

For a later chest/reward upgrade, keep `baseRarity` unchanged and update only `rarity`. The shared helper `RaritySystem.upgradeItem(item, steps)` preserves the original base rarity.

## Current centralized entries

- `items`: Time Freeze (Shop, Inventory, Sell, Item Details)
- `chests`: Fixed Chest, Random Chest, Select Chest (Inventory and Chest Claim)
- `avatars`: Male Villager, Female Villager (Avatar Catalog and Preview)

## Removing rarity

An asset without a `rarity` value has **no badge and no rarity outline**. In the central config, you can explicitly remove an existing rarity by setting both values to `null`, for example:

```js
timefreeze: { rarity: null, baseRarity: null }
```

## Visual behavior

- Rarity badges are compact, rounded, two-tone labels. Their colors match the rarity tier.
- Cards and slots with rarity show a matching outline; empty/no-rarity assets do not.
- Full rarity effects are reserved for selected item details and avatar previews. Avatar effects follow each transparent PNG’s native silhouette; no square preview container is used.
- Activated Time Freeze items in a live Game Mode session do not display rarity effects.
- Rarity does not add stats or stat multipliers. Existing shop prices, selling rules, and mechanics remain unchanged.

## Chest contents

The template has three chest types, but no reward pools or drop-rate tables are configured. Chest rarity is independent of future reward rarity. Chest opening remains safely unavailable until actual reward data is provided; no placeholder rewards or invented probabilities are added.
