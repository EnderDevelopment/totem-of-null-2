import {
  world,
  system,
  EquipmentSlot,
  ItemStack,
  Enchantment,
  EnchantmentTypes,
} from "@minecraft/server";

const TOTEM_ID = "nulltotem:null_totem";
const NULL_ID = "nulltotem:null";
const NULL_COUNT = 5;

function playerHoldingTotem(player) {
  const equippable = player.getComponent("minecraft:equippable");
  if (!equippable) return false;
  for (const slot of [EquipmentSlot.Mainhand, EquipmentSlot.Offhand]) {
    const item = equippable.getEquipment(slot);
    if (item && item.typeId === TOTEM_ID) return true;
  }
  return false;
}

function removeAllNulls() {
  let removed = 0;
  const dims = new Set();
  for (const player of world.getAllPlayers()) dims.add(player.dimension);
  for (const dim of dims) {
    for (const entity of dim.getEntities()) {
      if (entity.typeId !== NULL_ID) continue;
      try {
        entity.triggerEvent("nulltotem:vanish");
        removed++;
      } catch {
        // entity already gone
      }
    }
  }
  return removed;
}

function makeArmor(itemId) {
  const item = new ItemStack(itemId, 1);
  try {
    const ench = item.getComponent("minecraft:enchantable");
    if (ench) {
      const protType = EnchantmentTypes.get("protection");
      const unbType = EnchantmentTypes.get("unbreaking");
      const mendType = EnchantmentTypes.get("mending");
      if (protType) ench.addEnchantment(new Enchantment(protType, 4));
      if (unbType) ench.addEnchantment(new Enchantment(unbType, 3));
      if (mendType) ench.addEnchantment(new Enchantment(mendType, 1));
    }
  } catch {
    // enchanting unavailable on this slot
  }
  return item;
}

function equipNull(entity) {
  try {
    const equippable = entity.getComponent("minecraft:equippable");
    if (!equippable) return;
    equippable.setEquipment(EquipmentSlot.Head, makeArmor("minecraft:netherite_helmet"));
    equippable.setEquipment(EquipmentSlot.Chest, makeArmor("minecraft:netherite_chestplate"));
    equippable.setEquipment(EquipmentSlot.Legs, makeArmor("minecraft:netherite_leggings"));
    equippable.setEquipment(EquipmentSlot.Feet, makeArmor("minecraft:netherite_boots"));
  } catch {
    // equipment unavailable
  }
}

function buffNull(entity) {
  try {
    entity.addEffect("strength", 1200, { amplifier: 1, showParticles: true }); // Strength II
    entity.addEffect("speed", 1200, { amplifier: 0, showParticles: true }); // Speed I
    entity.addEffect("fire_resistance", 1200, { amplifier: 0, showParticles: false }); // Fire Resistance
  } catch {
    // effects unavailable
  }
}

function buffPlayer(player) {
  try {
    player.addEffect("speed", 1200, { amplifier: 0, showParticles: true }); // Speed I
    player.addEffect("fire_resistance", 1200, { amplifier: 0, showParticles: false }); // Fire Resistance
  } catch {
    // effects unavailable
  }
}

function spawnNulls(player) {
  const dim = player.dimension;
  const spawned = [];
  for (let i = 0; i < NULL_COUNT; i++) {
    const angle = (Math.PI * 2 * i) / NULL_COUNT + Math.random() * 0.6;
    const radius = 4 + Math.random() * 3;
    const x = Math.floor(player.location.x + Math.cos(angle) * radius) + 0.5;
    const z = Math.floor(player.location.z + Math.sin(angle) * radius) + 0.5;
    const y = Math.floor(player.location.y) + 1;
    const entity = dim.spawnEntity(NULL_ID, { x, y, z });
    if (!entity) continue;
    equipNull(entity);
    entity.addTag("nulltotem:guard");
    entity.addTag("nulltotem:target:" + player.id);
    spawned.push(entity);
  }
  return spawned;
}

world.beforeEvents.chatSend.subscribe((event) => {
  const message = event.message.trim().toLowerCase();
  const player = event.sender;

  if (message === "!null attack") {
    event.cancel = true;
    system.run(() => {
      let existing = 0;
      for (const entity of player.dimension.getEntities()) {
        if (entity.typeId === NULL_ID) existing++;
      }
      if (existing > 0) {
        player.sendMessage("The Nulls are already here!");
        return;
      }
      const spawned = spawnNulls(player);
      if (spawned.length === 0) {
        player.sendMessage("The Nulls could not break through!");
        return;
      }
      for (const entity of spawned) buffNull(entity);
      buffPlayer(player);
      for (const other of world.getAllPlayers()) {
        other.sendMessage(`${player.name} has been marked. The Nulls are coming...`);
      }
    });
    return;
  }

  if (message === "!null stop") {
    event.cancel = true;
    system.run(() => {
      const removed = removeAllNulls();
      if (removed > 0) {
        player.sendMessage("The Nulls sink back into the void.");
      } else {
        player.sendMessage("There are no Nulls to stop.");
      }
    });
    return;
  }
});

// ---------------------------------------------------------------------------
// Totem of Undying: save the player from lethal damage, then remove all Nulls
// ---------------------------------------------------------------------------

function consumeTotem(player) {
  const equippable = player.getComponent("minecraft:equippable");
  if (!equippable) return;
  for (const slot of [EquipmentSlot.Mainhand, EquipmentSlot.Offhand]) {
    const item = equippable.getEquipment(slot);
    if (item && item.typeId === TOTEM_ID) {
      if (item.amount > 1) {
        item.amount -= 1;
        equippable.setEquipment(slot, item);
      } else {
        equippable.setEquipment(slot, undefined);
      }
      return;
    }
  }
}

function totemSave(player) {
  try {
    player.playSound("random.totem");
  } catch {
    // sound unavailable
  }
  try {
    player.onScreenDisplay.setActionBar("All the Nulls fell into the void!");
  } catch {
    // titles unavailable
  }
  consumeTotem(player);
  removeAllNulls();
  for (const other of world.getAllPlayers()) {
    other.sendMessage("All the Nulls fell into the void!");
  }
}

function tryTotemSave(player) {
  if (!playerHoldingTotem(player)) return false;
  system.run(() => {
    const health = player.getComponent("minecraft:health");
    if (health) {
      try {
        health.resetToMaxValue();
      } catch {
        try {
          health.setCurrentValue(health.effectiveMax);
        } catch {
          // cannot heal
        }
      }
    }
    try {
      player.addEffect("regeneration", 900, { amplifier: 1, showParticles: true });
      player.addEffect("absorption", 100, { amplifier: 1, showParticles: true });
      player.addEffect("fire_resistance", 800, { amplifier: 0, showParticles: false });
    } catch {
      // effects unavailable
    }
    totemSave(player);
  });
  return true;
}

// Intercept lethal damage before it is applied
world.beforeEvents.entityHurt.subscribe((event) => {
  const entity = event.hurtEntity;
  if (!entity || entity.typeId !== "minecraft:player") return;
  const health = entity.getComponent("minecraft:health");
  if (!health) return;
  if (health.currentValue - event.damage > 0) return;
  if (tryTotemSave(entity)) {
    event.cancel = true;
  }
});

// Fallback: if the player still dies (void, /kill), revive on respawn
const pendingRespawn = new Set();

world.afterEvents.entityDie.subscribe((event) => {
  const entity = event.deadEntity;
  if (!entity || entity.typeId !== "minecraft:player") return;
  if (!playerHoldingTotem(entity)) return;
  pendingRespawn.add(entity.id);
});

world.afterEvents.playerSpawn.subscribe((event) => {
  const player = event.player;
  if (!event.initialSpawn && pendingRespawn.has(player.id)) {
    pendingRespawn.delete(player.id);
    system.run(() => {
      tryTotemSave(player);
    });
  }
});
