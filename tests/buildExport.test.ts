import { describe, expect, it } from 'vitest'
import { buildFileName, itemForPlanner, pobToBuild } from '../src/shared/buildExport'

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build level="90" className="Mercenary" ascendClassName="Gemling Legionnaire" />
  <Tree activeSpec="2">
    <Spec title="Leveling" nodes="1" ascendancyInternalId="Mercenary1" />
    <Spec title="Endgame" treeVersion="0_5" classInternalId="Mercenary" ascendancyInternalId="Mercenary3" nodes="59915,3251,999999,4242">
      <URL>https://x</URL>
      <WeaponSet2 nodes="4242" />
    </Spec>
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" label="">
        <Gem nameSpec="Explosive Grenade" gemId="Metadata/Items/Gems/SkillGemExplosiveGrenade" enabled="true" />
        <Gem nameSpec="Scattershot II" gemId="Metadata/Items/Gems/SupportGemScattershotTwo" enabled="true" />
        <Gem nameSpec="Off" gemId="Metadata/Items/Gems/SupportGemFoo" enabled="false" />
      </Skill>
      <Skill enabled="true"><Gem nameSpec="Herald of Ash" gemId="Metadata/Items/Gems/SkillGemHeraldOfAsh" enabled="true" /></Skill>
      <Skill enabled="false"><Gem gemId="Metadata/Items/Gems/SkillGemDisabled" /></Skill>
      <Skill enabled="true" source="Item:3:Foo"><Gem gemId="Metadata/Items/Gems/SkillGemFromItem" /></Skill>
    </SkillSet>
  </Skills>
  <Items activeItemSet="1">
    <Item id="1">
Rarity: RARE
Doom Bite
Siege Crossbow
Unique ID: abc
Item Level: 82
Quality: 20
Sockets: S S
Rune: Iron Rune
LevelReq: 79
Implicits: 1
{enchant}{rune}12% increased Physical Damage
{tags:physical_damage}{range:0.5}225% increased Physical Damage
Adds 19 to 33 Physical Damage
Corrupted
<ModRange id="1" range="0.5"/>
    </Item>
    <Item id="2">
Rarity: UNIQUE
Headhunter
Heavy Belt
    </Item>
    <Item id="3">
Rarity: MAGIC
Ultimate Life Flask of the Doctor
61% increased Recovery rate
    </Item>
    <ItemSet id="1">
      <Slot name="Weapon 1" itemId="1" />
      <Slot name="Belt" itemId="2" />
      <Slot name="Flask 2" itemId="3" />
      <Slot name="Helmet" itemId="0" />
    </ItemSet>
  </Items>
</PathOfBuilding2>`

const IDS = { '59915': 'projectiles18', '3251': 'attributes1', '4242': 'weaponnode' }

describe('buildExport', () => {
  it('pasa árbol, gemas y equipo al formato del juego', () => {
    const { build, skipped } = pobToBuild(XML, { name: 'Mi build', link: 'https://pobb.in/x', passiveIds: IDS })
    expect(build.name).toBe('Mi build')
    expect(build.ascendancy).toBe('Mercenary3')
    expect(build.passives).toEqual([{ id: 'projectiles18' }, { id: 'attributes1' }, { id: 'weaponnode', weapon_set: 2 }])
    expect(skipped.passives).toBe(1)
    expect(build.skills).toEqual([
      { id: 'Metadata/Items/Gems/SkillGemExplosiveGrenade', support_skills: [{ id: 'Metadata/Items/Gems/SupportGemScattershotTwo' }] },
      { id: 'Metadata/Items/Gems/SkillGemHeraldOfAsh' },
    ])
    expect(build.inventory_slots).toEqual([
      {
        inventory_id: 'Weapon1', slot_x: 0, slot_y: 0,
        additional_text: 'Siege Crossbow\n1. 12% increased Physical Damage\n2. 225% increased Physical Damage\n3. Adds 19 to 33 Physical Damage',
      },
      { inventory_id: 'Belt1', slot_x: 0, slot_y: 0, unique_name: 'Headhunter' },
      { inventory_id: 'Flask1', slot_x: 1, slot_y: 0, additional_text: 'Ultimate Life Flask of the Doctor\n1. 61% increased Recovery rate' },
    ])
  })

  it('objetos y nombres de archivo', () => {
    expect(itemForPlanner('Rarity: UNIQUE\nRedemption\nBase')).toEqual({ unique_name: 'Redemption' })
    expect(itemForPlanner('sin rareza')).toBeNull()
    expect(buildFileName('PoB: a/b?')).toBe('PoB a b.build')
  })
})
