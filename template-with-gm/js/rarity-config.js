/* ============================================================================
   RARITY SETTINGS — EDIT THIS FILE ONLY
   ---------------------------------------------------------------------------
   Change the rarity value beside an ID to update that asset everywhere.
   Allowed values: Common, Uncommon, Rare, Epic, Legendary, Mythic, Divine

   Keep baseRarity and rarity the same for a normal/manual assignment.
   Set both to null to explicitly remove rarity from an asset.
   baseRarity = original rarity; rarity = current rarity (can be upgraded later).
   Do not add stats here. This file controls rarity metadata only.
   ============================================================================ */
window.RARITY_CONFIG = {
  // ITEMS (Shop + Inventory + Sell + Item Details)
  items: {
    timefreeze: { rarity: 'Common', baseRarity: 'Common' }
  },

  // CHESTS (Inventory + Chest Claim / Preview)
  chests: {
    'chest-fixed':  { rarity: 'Common', baseRarity: 'Common' },
    'chest-random': { rarity: 'Common', baseRarity: 'Common' },
    'chest-select': { rarity: 'Common', baseRarity: 'Common' }
  },

  // AVATARS (Avatar Catalog + Avatar Preview)
  avatars: {
    'male-villager':   { rarity: 'Divine', baseRarity: 'Divine' },
    'female-villager': { rarity: 'Common', baseRarity: 'Common' }
  }
};
