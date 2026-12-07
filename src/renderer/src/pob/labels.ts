import { tr } from '../../../shared/i18n'
// Nombres en español de las stats y huecos de Path of Building (PoB los da en inglés).
// Lo que no esté aquí se muestra tal cual.

const STATS: Record<string, string> = {
  'Average Damage': tr('Daño medio'), 'Average Hit': tr('Golpe medio'), 'Average Burst Damage': tr('Daño de ráfaga medio'),
  'Attack Rate': tr('Ataques por segundo'), 'Cast Rate': tr('Lanzamientos por segundo'), 'Attack/Cast Rate': tr('Usos por segundo'),
  'Firing Rate': tr('Disparos por segundo'), 'Hit Rate': tr('Golpes por segundo'), 'Cast Time': tr('Tiempo de lanzamiento'),
  'Crit Chance': tr('Prob. de crítico'), 'Effective Crit Chance': tr('Prob. de crítico efectiva'), 'Crit Multiplier': tr('Multiplicador de crítico'),
  'Hit Chance': tr('Prob. de acertar'), 'Uncap. Hit Chance': tr('Prob. de acertar (sin tope)'),
  'Hit DPS': tr('DPS de golpe'), 'DoT DPS': tr('DPS de daño en el tiempo'), 'Total DoT DPS': tr('DPS total en el tiempo'),
  'Combined DPS': 'DPS combinado', 'Full DPS': tr('DPS total (todas las habilidades)'), 'Full Dot DPS': tr('DPS en el tiempo (todas)'),
  'Skill DPS': tr('DPS de la habilidad'), 'Total DPS inc. DoT': tr('DPS total con daño en el tiempo'),
  'Bleed DPS': tr('DPS de sangrado'), 'Ignite DPS': tr('DPS de ignición'), 'Poison DPS': tr('DPS de veneno'), 'Impale DPS': tr('DPS de empalar'),
  'Total DPS inc. Bleed': tr('DPS total con sangrado'), 'Total DPS inc. Ignite': tr('DPS total con ignición'),
  'Total DPS inc. Poison': tr('DPS total con veneno'), 'Total DPS inc. Impale': tr('DPS total con empalar'),
  'AoE Radius': tr('Radio de área'), 'Projectile Count': tr('Proyectiles'), 'Pierce Count': tr('Perforaciones'), 'Fork Count': tr('Bifurcaciones'),
  'Max Chain Count': tr('Encadenamientos'), 'Skill Duration': tr('Duración de la habilidad'), 'Skill Cooldown': tr('Recarga de la habilidad'),
  'Mana Cost': tr('Coste de maná'), 'Mana Cost per second': tr('Coste de maná por segundo'), 'Life Cost': tr('Coste de vida'),
  'Life Cost per second': tr('Coste de vida por segundo'), 'Energy Shield Cost': tr('Coste de escudo de energía'),
  'Strength': tr('Fuerza'), 'Dexterity': tr('Destreza'), 'Intelligence': tr('Inteligencia'),
  'Strength Required': tr('Fuerza requerida'), 'Dexterity Required': tr('Destreza requerida'), 'Intelligence Required': tr('Inteligencia requerida'),
  'Effective Hit Pool': tr('Reserva efectiva de golpes (EHP)'), 'Phys. Damage Reduction': tr('Reducción de daño físico'),
  'Phys Max Hit': tr('Golpe máximo físico'), 'Fire Max Hit': tr('Golpe máximo de fuego'), 'Cold Max Hit': tr('Golpe máximo de hielo'),
  'Lightning Max Hit': tr('Golpe máximo de rayo'), 'Chaos Max Hit': tr('Golpe máximo de caos'), 'Elemental Max Hit': tr('Golpe máximo elemental'),
  'Total Life': tr('Vida total'), 'Unreserved Life': tr('Vida sin reservar'), 'Life Recoverable': tr('Vida recuperable'),
  'Life Regen': tr('Regeneración de vida'), 'Life Recovery': tr('Recuperación de vida'), 'Net Life Recovery': tr('Recuperación neta de vida'),
  'Energy Shield': tr('Escudo de energía'), 'Recoverable ES': tr('Escudo de energía recuperable'), 'ES Regen': tr('Regeneración de escudo'),
  'ES Recovery': tr('Recuperación de escudo'), 'Net ES Recovery': tr('Recuperación neta de escudo'),
  'Total Mana': tr('Maná total'), 'Unreserved Mana': tr('Maná sin reservar'), 'Mana Regen': tr('Regeneración de maná'),
  'Mana Recovery': tr('Recuperación de maná'), 'Net Mana Recovery': tr('Recuperación neta de maná'),
  'Total Spirit': tr('Espíritu total'), 'Unreserved Spirit': tr('Espíritu sin reservar'),
  'Armour': tr('Armadura'), 'Evasion Rating': tr('Evasión'), 'Evade Chance': tr('Prob. de evadir'), 'Melee Evade Chance': tr('Prob. de evadir cuerpo a cuerpo'),
  'Projectile Evade Chance': tr('Prob. de evadir proyectiles'), 'Deflection Rating': tr('Desvío'), 'Deflect Chance': tr('Prob. de desviar'),
  'Block Chance': tr('Prob. de bloquear'), 'Spell Block Chance': tr('Prob. de bloquear hechizos'),
  'Fire Resistance': tr('Resistencia al fuego'), 'Cold Resistance': tr('Resistencia al hielo'),
  'Lightning Resistance': tr('Resistencia al rayo'), 'Chaos Resistance': tr('Resistencia al caos'),
  'Fire Res. Over Max': tr('Res. al fuego sobre el máximo'), 'Cold Res. Over Max': tr('Res. al hielo sobre el máximo'),
  'Lightning Res. Over Max': tr('Res. al rayo sobre el máximo'), 'Chaos Res. Over Max': tr('Res. al caos sobre el máximo'),
  'Movement Speed Modifier': tr('Velocidad de movimiento'), 'Skill Movement Speed': tr('Velocidad al usar la habilidad'), 'Item Rarity': tr('Rareza de objetos'), 'Item Quantity': tr('Cantidad de objetos'),
  'Total Degen': tr('Degeneración total'), 'Total Net Recovery': tr('Recuperación neta total'), 'Rage': tr('Furia'),
  'Active Minion Limit': tr('Esbirros máximos'), 'Presence Radius': tr('Radio de presencia'), 'Reload Time': tr('Tiempo de recarga'),
  'MH Accuracy': tr('Precisión (mano principal)'), 'OH Accuracy': tr('Precisión (mano secundaria)'),
  'Devotion': tr('Devoción'), 'Tribute': tr('Tributo'), 'Total Darkness': tr('Oscuridad total'), 'Reserved Darkness': tr('Oscuridad reservada'),
  '%Inc Life': tr('% vida aumentada'), '%Inc Mana from Tree': tr('% maná aumentado (árbol)'), '%Inc ES from Tree': tr('% escudo aumentado (árbol)'),
  '%Inc Evasion from Tree': tr('% evasión aumentada (árbol)'), '%Inc Armour from Tree': tr('% armadura aumentada (árbol)'),
  'Life Leech/On Hit Rate': tr('Robo de vida / al golpear'), 'Mana Leech/On Hit Rate': tr('Robo de maná / al golpear'),
  'ES Leech/On Hit Rate': tr('Robo de escudo / al golpear'), 'Rage Regen': tr('Regeneración de ira'),
  'Life Regen Recovery': tr('Regeneración de vida'), 'Mana Regen Recovery': tr('Regeneración de maná'),
  'Stun Threshold': tr('Umbral de aturdimiento'), 'Ailment Threshold': tr('Umbral de estados'), 'Spell Suppression Chance': tr('Prob. de suprimir hechizos'),
  'Total Damage per Bleed': tr('Daño por sangrado'), 'Total Damage per Ignite': tr('Daño por ignición'), 'Total Damage per Poison': tr('Daño por veneno'),
}

const SLOTS: Record<string, string> = {
  'Weapon 1': tr('Arma'), 'Weapon 2': tr('Mano secundaria'), 'Weapon 1 Swap': tr('Arma (cambio)'), 'Weapon 2 Swap': tr('Mano secundaria (cambio)'),
  Helmet: tr('Casco'), 'Body Armour': tr('Armadura'), Gloves: tr('Guantes'), Boots: tr('Botas'), Amulet: tr('Amuleto'),
  'Ring 1': tr('Anillo') + ' 1', 'Ring 2': tr('Anillo') + ' 2', 'Ring 3': tr('Anillo') + ' 3', Belt: tr('Cinturón'),
  'Flask 1': tr('Frasco') + ' 1', 'Flask 2': tr('Frasco') + ' 2', 'Charm 1': tr('Talismán 1'), 'Charm 2': tr('Talismán 2'), 'Charm 3': tr('Talismán 3'),
}

export const statLabel = (l: string) => STATS[l] ?? l
export const slotLabel = (s?: string) => (s ? SLOTS[s] ?? s.replace(/^Weapon/, tr('Arma')).replace(/^Jewel/, tr('Joya')) : '')

/** Stats clave que se resumen arriba (el primero de cada grupo que tenga la build). */
export const KEY_STATS: { label: string; stats: string[] }[] = [
  { label: tr('Daño'), stats: ['FullDPS', 'CombinedDPS', 'TotalDPS', 'TotalDot'] },
  { label: 'EHP', stats: ['TotalEHP'] },
  { label: tr('Vida'), stats: ['Life'] },
  { label: tr('Escudo de energía'), stats: ['EnergyShield'] },
  { label: tr('Espíritu'), stats: ['Spirit'] },
  { label: tr('Fuego'), stats: ['FireResist'] },
  { label: tr('Hielo'), stats: ['ColdResist'] },
  { label: tr('Rayo'), stats: ['LightningResist'] },
  { label: tr('Caos'), stats: ['ChaosResist'] },
]

/** Colores de rareza como en el juego. */
export const RARITY_COLOR: Record<string, string> = {
  NORMAL: '#c8c8c8', MAGIC: '#8888ff', RARE: '#ffff77', UNIQUE: '#af6025', RELIC: '#60c060',
}
