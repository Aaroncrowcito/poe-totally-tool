-- Puente entre PoE Totally Tool y el motor de Path of Building (modo sin ventana).
-- Se ejecuta después de HeadlessWrapper.lua. Entrada: global __companion_in (JSON
-- {fn, args}); salida: JSON {ok, result} o {ok=false, error}.
local json = require("dkjson")

-- Quita los códigos de color de PoB (^x8888FF, ^7).
local function clean(t) return (tostring(t or ""):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")) end
local function skillFlags()
	local env = build.calcsTab.mainEnv
	local ms = env and env.player and env.player.mainSkill
	return ms and ms.activeEffect and ms.activeEffect.statSet and ms.activeEffect.statSet.skillFlags or {}
end

-- Lista de stats que PoB enseña en la barra lateral (etiqueta, formato, si menos es mejor…).
local function statList(output, list)
	local out = {}
	if not output then return out end
	local flags = skillFlags()
	for _, s in ipairs(list or {}) do
		if s.stat and not s.childStat and s.stat ~= "SkillDPS" and (not s.flag or flags[s.flag]) then
			local v = output[s.stat]
			-- Igual que la barra de PoB: sin condFunc, los valores a 0 no se enseñan.
			if type(v) == "number" and ((s.condFunc and s.condFunc(v, output)) or (not s.condFunc and v ~= 0)) and not s.hideStat then
				out[#out + 1] = {
					stat = s.stat, label = s.label, fmt = s.fmt, value = v,
					pc = (s.pc or s.mod) and true or false, lowerIsBetter = s.lowerIsBetter and true or false,
				}
			end
		end
	end
	return out
end

-- Diferencias entre dos salidas del calculador, con la misma lista de stats que PoB.
local function diffList(base, new, list)
	local out = {}
	if not base or not new then return out end
	local flags = skillFlags()
	for _, s in ipairs(list or {}) do
		if s.stat and not s.childStat and s.stat ~= "SkillDPS" and (not s.flag or flags[s.flag]) then
			local a, b = base[s.stat] or 0, new[s.stat] or 0
			if type(a) == "number" and type(b) == "number" then
				local d = b - a
				if s.stat == "FullDPS" and not new[s.stat] then d = 0 end
				if (d > 0.001 or d < -0.001) and (not s.condFunc or s.condFunc(b, new) or s.condFunc(a, base)) then
					out[#out + 1] = {
						stat = s.stat, label = s.label, fmt = s.fmt, before = a, after = b, diff = d,
						pc = (s.pc or s.mod) and true or false,
						better = (s.lowerIsBetter and d < 0) or (not s.lowerIsBetter and d > 0),
					}
				end
			end
		end
	end
	return out
end

-- Líneas de mods de un objeto (solo la variante activa), con su tipo para colorearlas.
local function modLines(item, list, kind, out)
	for _, ml in ipairs(list or {}) do
		if not item.CheckModLineVariant or item:CheckModLineVariant(ml) then
			out[#out + 1] = {
				text = ml.line, kind = kind,
				crafted = ml.crafted and true or nil, fractured = ml.fractured and true or nil,
				desecrated = ml.desecrated and true or nil, mutated = ml.mutated and true or nil,
				unsupported = (ml.extra ~= nil) or nil,
			}
		end
	end
end

local function round1(v) return math.floor(v * 10 + 0.5) / 10 end

-- Propiedades calculadas por PoB (defensas, daño del arma…), como en el tooltip del juego.
local function itemProps(item)
	local p = {}
	local add = function(label, value) p[#p + 1] = { label = label, value = value } end
	if item.quality and item.quality > 0 then add("Quality", "+" .. item.quality .. "%") end
	local a = item.armourData
	if a then
		if (a.BlockChance or 0) > 0 then add("Block chance", a.BlockChance .. "%") end
		if (a.Armour or 0) > 0 then add("Armour", tostring(a.Armour)) end
		if (a.Evasion or 0) > 0 then add("Evasion Rating", tostring(a.Evasion)) end
		if (a.EnergyShield or 0) > 0 then add("Energy Shield", tostring(a.EnergyShield)) end
		if (a.Ward or 0) > 0 then add("Ward", tostring(a.Ward)) end
	end
	local w = item.weaponData and item.weaponData[1]
	if w then
		if (w.PhysicalMax or 0) > 0 then add("Physical Damage", w.PhysicalMin .. "-" .. w.PhysicalMax) end
		for _, t in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do
			if (w[t .. "Max"] or 0) > 0 then add(t .. " Damage", w[t .. "Min"] .. "-" .. w[t .. "Max"]) end
		end
		if w.CritChance then add("Critical Hit Chance", round1(w.CritChance) .. "%") end
		if w.AttackRate then add("Attacks per Second", tostring(round1(w.AttackRate * 100) / 100)) end
	end
	if item.spiritValue then add("Spirit", tostring(item.spiritValue)) end
	return p
end

local function itemInfo(item, full)
	if not item then return nil end
	local info = {
		name = item.name, title = item.title, base = item.baseName, rarity = item.rarity,
		type = item.type, raw = item.BuildRaw and item:BuildRaw() or item.raw,
	}
	if full then
		local mods = {}
		modLines(item, item.enchantModLines, "enchant", mods)
		modLines(item, item.runeModLines, "rune", mods)
		modLines(item, item.implicitModLines, "implicit", mods)
		modLines(item, item.explicitModLines, "explicit", mods)
		info.mods = mods
		info.props = itemProps(item)
		local r = item.requirements or {}
		info.req = { level = r.level, str = (r.str or 0) > 0 and r.str or nil, dex = (r.dex or 0) > 0 and r.dex or nil, int = (r.int or 0) > 0 and r.int or nil }
		info.corrupted = item.corrupted and true or nil
		if (item.itemSocketCount or 0) > 0 then
			info.sockets = item.itemSocketCount
			local runes = {}
			for i = 1, item.itemSocketCount do runes[i] = item.runes[i] or "None" end
			info.runes = runes
		end
	end
	return info
end

local function slotItems()
	local out = {}
	local tab = build.itemsTab
	for _, slot in ipairs(tab.orderedSlots or {}) do
		if not slot.nodeId and slot.selItemId and slot.selItemId ~= 0 and not slot.inactive then
			local item = tab.items[slot.selItemId]
			if item then
				local info = itemInfo(item, true)
				info.slot = slot.slotName
				out[#out + 1] = info
			end
		end
	end
	return out
end

local function skills()
	local out = {}
	for i, g in ipairs(build.skillsTab.socketGroupList or {}) do
		local gems = {}
		for _, gem in ipairs(g.gemList or {}) do
			local gd = gem.gemData
			gems[#gems + 1] = {
				name = (gd and gd.name) or gem.nameSpec, level = gem.level, quality = gem.quality,
				enabled = gem.enabled ~= false,
				support = (gd and gd.grantedEffect and gd.grantedEffect.support) and true or false,
				unknown = (not gd) or nil,
			}
		end
		out[#out + 1] = {
			label = g.displayLabel or g.label, slot = g.slot, enabled = g.enabled ~= false,
			main = (i == build.mainSocketGroup), gems = gems,
		}
	end
	return out
end

local function tree()
	local keystones, notables, ascend = {}, {}, {}
	local count, ids, alloc = 0, {}, {}
	local spec = build.spec
	for id, node in pairs(spec.allocNodes or {}) do
		alloc[#alloc + 1] = id
		if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" then
			ids[#ids + 1] = id
			if node.ascendancyName then
				ascend[#ascend + 1] = node.dn
			else
				count = count + 1
				if node.type == "Keystone" then keystones[#keystones + 1] = node.dn
				elseif node.type == "Notable" then notables[#notables + 1] = node.dn end
			end
		end
	end
	table.sort(keystones) table.sort(notables) table.sort(ascend)
	-- Pasivas de atributo de PoE2: el nodo se convierte en Fuerza/Destreza/Inteligencia elegida.
	local overrides = {}
	for id, n in pairs(spec.hashOverrides or {}) do
		if spec.allocNodes[id] then overrides[tostring(id)] = { name = n.dn, stats = n.sd } end
	end
	-- Nodos asignados solo en un set de armas (1 o 2).
	local ws = {}
	for id, node in pairs(spec.allocNodes or {}) do
		if node.allocMode and node.allocMode ~= 0 then ws[tostring(id)] = node.allocMode end
	end
	return {
		points = count, keystones = keystones, notables = notables, ascendancy = ascend, nodes = ids,
		alloc = alloc, overrides = overrides, version = spec.treeVersion, ws = ws,
	}
end

-- Geometría del árbol de pasivas de la build cargada (para dibujarlo). Igual en todas las
-- builds de la misma versión, así que el servicio la guarda por versión.
local function treeGeometry()
	local tree = build.spec.tree
	local nodes, edges, seen = {}, {}, {}
	local minX, minY, maxX, maxY = math.huge, math.huge, -math.huge, -math.huge
	local function usable(n)
		return n and n.x and n.y and n.group and not n.isProxy and not n.group.isProxy and n.type ~= "OnlyImage"
	end
	for id, n in pairs(tree.nodes) do
		if usable(n) then
			nodes[#nodes + 1] = {
				id = id, x = math.floor(n.x + 0.5), y = math.floor(n.y + 0.5), t = n.type, n = n.dn, s = n.sd,
				a = n.ascendancyName, attr = n.isAttribute and true or nil,
			}
			if not n.ascendancyName then
				minX, minY = math.min(minX, n.x), math.min(minY, n.y)
				maxX, maxY = math.max(maxX, n.x), math.max(maxY, n.y)
			end
		end
	end
	for id, n in pairs(tree.nodes) do
		for _, c in pairs(n.connections or {}) do
			local o = tree.nodes[c.id]
			local key = math.min(id, c.id) .. "-" .. math.max(id, c.id)
			if usable(n) and usable(o) and id ~= c.id and not seen[key] and n.ascendancyName == o.ascendancyName
				and n.classesStart == nil and o.classesStart == nil then
				seen[key] = true
				local r, sweep = 0, 0
				local orbit = c.orbit or 0
				if orbit ~= 0 and tree.orbitRadii[math.abs(orbit) + 1] then
					local rr = tree.orbitRadii[math.abs(orbit) + 1] * tree.scaleImage
					local dx, dy = o.x - n.x, o.y - n.y
					local dist = math.sqrt(dx * dx + dy * dy)
					if dist > 0 and dist < rr * 2 then
						-- Mismo cálculo que PoB (BuildConnector): centro del arco a un lado de la cuerda.
						local perp = math.sqrt(rr * rr - dist * dist / 4) * (orbit > 0 and 1 or -1)
						local cx = n.x + dx / 2 + perp * (dy / dist)
						local cy = n.y + dy / 2 - perp * (dx / dist)
						local cross = (n.x - cx) * (o.y - cy) - (n.y - cy) * (o.x - cx)
						r, sweep = math.floor(rr + 0.5), cross > 0 and 1 or 0
					end
				end
				edges[#edges + 1] = { id, c.id, r, sweep }
			end
		end
	end
	return {
		version = build.spec.treeVersion, nodes = nodes, edges = edges,
		bounds = { math.floor(minX), math.floor(minY), math.ceil(maxX), math.ceil(maxY) },
	}
end

local function mainSkillName()
	local env = build.calcsTab.mainEnv
	local ms = env and env.player and env.player.mainSkill
	local ge = ms and ms.activeEffect and ms.activeEffect.grantedEffect
	return ge and ge.name or nil
end

-- Valores sueltos del calculador que usa el diagnóstico (no todos salen en la barra de PoB).
local RAW_KEYS = { "Life", "EnergyShield", "Ward", "Mana", "ManaUnreserved", "Spirit", "SpiritUnreserved", "ManaCost",
	"TotalEHP", "FullDPS", "CombinedDPS", "TotalDPS", "TotalDot", "HitChance", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	"Armour", "Evasion", "PhysicalDamageReduction", "EvadeChance", "EffectiveBlockChance", "EffectiveSpellBlockChance",
	"MovementSpeedMod", "Speed", "CritChance", "CritMultiplier", "AverageHit", "PhysicalMaximumHitTaken",
	"SecondMinimalMaximumHitTaken", "LifeRegenRecovery", "ManaRegenRecovery", "DeflectChance", "ExtraPoints" }
local function rawOutput(out)
	local r = {}
	if not out then return r end
	for _, k in ipairs(RAW_KEYS) do if type(out[k]) == "number" then r[k] = out[k] end end
	for _, el in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do
		for _, k in ipairs({ el .. "Resist", "Missing" .. el .. "Resist", el .. "ResistOverCap", el .. "ResistTotal" }) do
			if type(out[k]) == "number" then r[k] = out[k] end
		end
	end
	r.ChaosInoculation = out.ChaosInoculation and 1 or nil
	r.ManaHasCost = out.ManaHasCost and 1 or nil
	return r
end

-- Puntos de pasiva: gastados, disponibles a este nivel y de ascendencia.
local function pointsInfo()
	local spec = build.spec
	local used, asc, _, _, ws1, ws2 = spec:CountAllocNodes()
	local out = build.calcsTab.mainOutput or {}
	local extra = out.ExtraPoints or 0
	local L = build.characterLevel or 1
	local qp = 0
	for _, a in ipairs(build.acts or {}) do if a.level <= L then qp = a.questPoints end end
	local wsMax = (build.maxWeaponSets or 0) + (out.PassivePointsToWeaponSetPoints or 0)
	return {
		used = used - math.min(ws1, ws2), available = (L - 1) + qp + extra, max = 99 + (build.maxWeaponSets or 0) + extra,
		asc = asc, ascMax = 8, ws1 = ws1, ws2 = ws2, wsMax = wsMax,
	}
end

-- Engarces de joya asignados en el árbol que no tienen joya.
local function emptySockets()
	local n = 0
	local tab = build.itemsTab
	for id, node in pairs(build.spec.allocNodes or {}) do
		if node.type == "Socket" then
			local slot = tab.sockets and tab.sockets[id]
			if not slot or not slot.selItemId or slot.selItemId == 0 then n = n + 1 end
		end
	end
	return n
end

local function warnings()
	local out = {}
	local w = build.controls and build.controls.warnings and build.controls.warnings.lines or {}
	for _, l in pairs(w) do out[#out + 1] = (tostring(l):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")) end
	return out
end

-- Joyas puestas en el árbol (id del nodo -> objeto).
local function treeJewels()
	local out = {}
	local tab = build.itemsTab
	for id, slot in pairs(tab.sockets or {}) do
		if slot.selItemId and slot.selItemId ~= 0 and build.spec.allocNodes[id] then
			local item = tab.items[slot.selItemId]
			if item then out[tostring(id)] = itemInfo(item, true) end
		end
	end
	return out
end

-- Set de armas activo y si la build tiene algo en el segundo.
local function weaponSetInfo()
	local tab = build.itemsTab
	local has2 = false
	for _, name in ipairs({ "Weapon 1 Swap", "Weapon 2 Swap" }) do
		local s = tab.slots[name]
		if s and s.selItemId and s.selItemId ~= 0 then has2 = true end
	end
	return { active = tab.activeItemSet and tab.activeItemSet.useSecondWeaponSet and 2 or 1, has2 = has2 }
end

local function notesText()
	local e = build.notesTab and build.notesTab.controls and build.notesTab.controls.edit
	return e and clean(e.buf) or ""
end

local api = {}

function api.summary()
	local out = build.calcsTab.mainOutput
	local minion = out and out.Minion
	return {
		className = build.spec.curClassName, ascendancy = build.spec.curAscendClassName,
		level = build.characterLevel, mainSkill = mainSkillName(), mainGroup = build.mainSocketGroup,
		stats = statList(out, build.displayStats),
		minionStats = minion and statList(minion, build.minionDisplayStats) or {},
		items = slotItems(), skills = skills(), tree = tree(),
		raw = rawOutput(out), points = pointsInfo(), emptySockets = emptySockets(), warnings = warnings(),
		jewels = treeJewels(), weaponSet = weaponSetInfo(), notes = notesText(), skillType = (skillFlags().attack and "attack") or (skillFlags().spell and "spell") or nil,
	}
end

function api.load(args)
	loadBuildFromXML(args.xml, args.name or "Build")
	if not build.calcsTab.mainOutput then error("No se pudo calcular la build") end
	return api.summary()
end

-- Prueba un objeto (texto copiado del juego) en cada hueco donde cabe y devuelve los cambios.
function api.compareItem(args)
	local item = new("Item", args.raw)
	if not item.base then error("No reconozco este objeto (¿está copiado del juego en inglés?)") end
	item:BuildModList()
	local tab = build.itemsTab
	local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
	local results = {}
	for _, slot in ipairs(tab.orderedSlots or {}) do
		local name = slot.slotName
		local okSlot = not slot.nodeId and not slot.inactive and tab:IsItemValidForSlot(item, name)
			and (not slot.weaponSet or slot.weaponSet == (tab.activeItemSet.useSecondWeaponSet and 2 or 1))
		if okSlot then
			local output = calcFunc({ repSlotName = name, repItem = item })
			local cur = slot.selItemId and slot.selItemId ~= 0 and tab.items[slot.selItemId] or nil
			local entry = { slot = name, current = itemInfo(cur, true), changes = diffList(calcBase, output, build.displayStats) }
			if calcBase.Minion and output.Minion then
				entry.minionChanges = diffList(calcBase.Minion, output.Minion, build.minionDisplayStats)
			end
			results[#results + 1] = entry
		end
	end
	return { item = itemInfo(item, true), slots = results }
end

-- ---------- Recomendaciones de compra ----------
-- Mismo método que el "Trade for these items" de PoB (TradeQueryGenerator): se pone en el hueco
-- un objeto vacío de la misma base, se prueba cada mod que puede salir en esa categoría (valor
-- medio de su rango, Data/QueryMods.lua) y se mide cuánto cambia el KPI elegido.

local KPIS = {
	dps = { { stat = "FullDPS", w = 1 } },
	ehp = { { stat = "TotalEHP", w = 1 } },
	life = { { stat = "Life", w = 1 } },
	es = { { stat = "EnergyShield", w = 1 } },
	maxhit = { { stat = "SecondMinimalMaximumHitTaken", w = 1 } },
	balanced = { { stat = "FullDPS", w = 0.5 }, { stat = "TotalEHP", w = 0.5 } },
}
local RECO_SLOTS = { ["Weapon 1"] = true, ["Weapon 2"] = true, Helmet = true, ["Body Armour"] = true, Gloves = true,
	Boots = true, Amulet = true, ["Ring 1"] = true, ["Ring 2"] = true, ["Ring 3"] = true, Belt = true }
local SLOT_TYPE = { Helmet = "Helmet", ["Body Armour"] = "Body Armour", Gloves = "Gloves", Boots = "Boots",
	Amulet = "Amulet", ["Ring 1"] = "Ring", ["Ring 2"] = "Ring", ["Ring 3"] = "Ring", Belt = "Belt" }

local queryMods, tradeHelpers
local function resSum(out)
	local s = 0
	for _, el in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do s = s + (out[el .. "Resist"] or 0) end
	return s
end
-- Puntuación del KPI de una salida respecto a la build actual: ratio (1 = igual) o, para
-- resistencias, puntos de resistencia (capados).
local function kpiScore(kpi, base, out)
	if kpi == "res" then return resSum(out) end
	local s = 0
	for _, st in ipairs(KPIS[kpi]) do
		local b = data.powerStatList.GetFromOutput(base, { stat = st.stat }, true)
		local n = data.powerStatList.GetFromOutput(out, { stat = st.stat }, true)
		local r
		if b == math.huge then r = 1 elseif n == math.huge then r = 2 else r = math.min(n / ((b ~= 0) and b or 1), 2) end
		s = s + r * st.w
	end
	return s
end
local function modLineFor(entry, value)
	local sc = entry.specialCaseData or {}
	local line
	if (value == 1 or value == -1) and sc.overrideModLineSingular then line = sc.overrideModLineSingular
	elseif value ~= 1 and value ~= -1 and sc.overrideModLinePlural then line = sc.overrideModLinePlural
	elseif sc.overrideModLine then line = sc.overrideModLine
	else line = entry.tradeMod.text end
	if line:find("+#", 1, true) and value >= 0 then line = line:gsub("#", tostring(value))
	elseif entry.usePositiveSign and value >= 0 then line = line:gsub("#", "+" .. tostring(value))
	else line = line:gsub("+?#", tostring(value)) end
	return (line:gsub("%(Local%)", ""):gsub("%s+$", ""))
end
local function emptyBase(slotName)
	local want, best = SLOT_TYPE[slotName], nil
	if not want then return nil end
	for name, base in pairs(data.itemBases) do
		if base.type == want and not base.hidden and (not best or (base.req and base.req.level or 0) > (best.lvl or 0)) and (base.req and base.req.level or 0) <= (build.characterLevel or 100) then
			best = { name = name, lvl = base.req and base.req.level or 0 }
		end
	end
	return best and best.name
end

function api.recommend(args)
	local kpi = args.kpi or "dps"
	if kpi ~= "res" and not KPIS[kpi] then error("KPI desconocido: " .. kpi) end
	queryMods = queryMods or LoadModule("Data/QueryMods")
	tradeHelpers = tradeHelpers or LoadModule("Classes/TradeHelpers")
	local tab = build.itemsTab
	local calcFunc, base = build.calcsTab:GetMiscCalculator()
	local curScore = kpiScore(kpi, base, base)
	local slots = {}
	for _, slot in ipairs(tab.orderedSlots or {}) do
		local name = slot.slotName
		if RECO_SLOTS[name] and not slot.nodeId and not slot.inactive
			and (not slot.weaponSet or slot.weaponSet == (tab.activeItemSet.useSecondWeaponSet and 2 or 1)) then
			local cur = slot.selItemId and slot.selItemId ~= 0 and tab.items[slot.selItemId] or nil
			local baseName = cur and cur.baseName or emptyBase(name)
			local catStr, cat = tradeHelpers.getTradeCategory(name, cur)
			if baseName and cat then
				local test = new("Item", "Rarity: RARE\nStat Tester\n" .. baseName)
				if test.base then
					local blankOut = calcFunc({ repSlotName = name, repItem = test })
					local blank = kpiScore(kpi, base, blankOut)
					local mods, seen = {}, {}
					for _, group in ipairs({ "Explicit" }) do
						for _, entry in pairs(queryMods[group] or {}) do
							local range = entry[cat]
							if range and not seen[entry.tradeMod.id] then
								seen[entry.tradeMod.id] = true
								local value = math.ceil((range.max - range.min) * 0.5 + range.min)
								if value ~= 0 then
									local line = modLineFor(entry, value)
									test.explicitModLines = { { line = line, custom = true } }
									test:BuildAndParseRaw()
									local d = kpiScore(kpi, base, calcFunc({ repSlotName = name, repItem = test })) - blank
									if d > 0.0001 then
										mods[#mods + 1] = { id = entry.tradeMod.id, text = line, value = value, gain = d, weight = d / math.abs(value) }
									end
								end
							end
						end
					end
					table.sort(mods, function(a, b) return a.gain > b.gain end)
					-- Objeto "ideal" aproximado: los 6 mejores mods juntos (3 prefijos + 3 sufijos).
					local ideal = 0
					if #mods > 0 then
						test.explicitModLines = {}
						for i = 1, math.min(6, #mods) do test.explicitModLines[i] = { line = mods[i].text, custom = true } end
						test:BuildAndParseRaw()
						ideal = kpiScore(kpi, base, calcFunc({ repSlotName = name, repItem = test })) - blank
					end
					local top = {}
					for i = 1, math.min(32, #mods) do top[i] = mods[i] end
					slots[#slots + 1] = {
						slot = name, category = catStr, current = itemInfo(cur, true),
						currentGain = curScore - blank, idealGain = ideal, mods = top,
					}
				end
			end
		end
	end
	-- Objetos de la guía probados en tu build.
	local guide = {}
	for _, g in ipairs(args.guideItems or {}) do
		local item = new("Item", g.raw)
		if item.base then
			item:BuildModList()
			local best
			for _, slot in ipairs(tab.orderedSlots or {}) do
				local name = slot.slotName
				if RECO_SLOTS[name] and not slot.nodeId and tab:IsItemValidForSlot(item, name)
					and (not slot.weaponSet or slot.weaponSet == (tab.activeItemSet.useSecondWeaponSet and 2 or 1))
					and (name == g.slot or not best) then
					local d = kpiScore(kpi, base, calcFunc({ repSlotName = name, repItem = item })) - curScore
					if not best or name == g.slot then best = { slot = name, gain = d } end
				end
			end
			if best then guide[#guide + 1] = { slot = best.slot, gain = best.gain, item = itemInfo(item, true) } end
		end
	end
	local current
	if kpi == "res" then current = curScore else
		current = 0
		for _, st in ipairs(KPIS[kpi]) do current = current + data.powerStatList.GetFromOutput(base, { stat = st.stat }, true) * st.w end
	end
	return { kpi = kpi, current = current, slots = slots, guide = guide }
end

-- Ganancia del KPI de varios objetos (texto) puestos en un hueco de tu build.
function api.scoreItems(args)
	local kpi = args.kpi or "dps"
	local calcFunc, base = build.calcsTab:GetMiscCalculator()
	local cur = kpiScore(kpi, base, base)
	local out = {}
	for i, raw in ipairs(args.items or {}) do
		local ok, res = pcall(function()
			local item = new("Item", raw)
			if not item.base then return nil end
			item:BuildModList()
			return kpiScore(kpi, base, calcFunc({ repSlotName = args.slot, repItem = item })) - cur
		end)
		out[i] = ok and res or false
	end
	return out
end

-- ---------- Asesor de únicos ----------
local function dpsOf(o)
	if not o then return 0 end
	if (o.FullDPS or 0) > 0 then return o.FullDPS end
	return o.CombinedDPS or o.TotalDPS or 0
end
local function rel(a, b) return (b and b ~= 0) and (a - b) / b * 100 or 0 end

-- Todos los únicos que caben en un hueco y cuánto cambian la build si los equipas.
function api.uniqueAdvisor(args)
	local tab = build.itemsTab
	local slotName = args.slot
	local slot = tab.slots[slotName]
	if not slot then error("Hueco desconocido: " .. tostring(slotName)) end
	local calcFunc, base = build.calcsTab:GetMiscCalculator()
	local level = build.characterLevel or 100
	local out = {}
	for name, item in pairs(main.uniqueDB and main.uniqueDB.list or {}) do
		local ok, res = pcall(function()
			if not item.base or not tab:IsItemValidForSlot(item, slotName) then return nil end
			local o = calcFunc({ repSlotName = slotName, repItem = item })
			local req = item.requirements and item.requirements.level or 0
			local lines = {}
			for _, l in ipairs(item.explicitModLines or {}) do
				if #lines < 3 and not l.extra then lines[#lines + 1] = clean(l.line) end
			end
			return {
				name = item.title or name, base = item.baseName, type = item.type, req = req, canUse = req <= level,
				raw = item:BuildRaw(), lines = lines,
				dps = rel(dpsOf(o), dpsOf(base)), ehp = rel(o.TotalEHP or 0, base.TotalEHP or 0),
				life = (o.Life or 0) - (base.Life or 0), es = (o.EnergyShield or 0) - (base.EnergyShield or 0),
				res = resSum(o) - resSum(base),
			}
		end)
		if ok and res then out[#out + 1] = res end
	end
	return out
end

-- ---------- Runas y núcleos de alma ----------
-- Copia del objeto con estos engarces y runas (los mods de runa los recalcula PoB).
local function withRunes(item, runes, count)
	local it = new("Item", item:BuildRaw())
	count = count or it.itemSocketCount or 0
	it.sockets = {}
	for i = 1, count do it.sockets[i] = { group = i - 1 } end
	it.itemSocketCount = count
	it.runes = {}
	for i = 1, count do it.runes[i] = runes[i] or "None" end
	it:UpdateRunes()
	it:BuildModList()
	return it
end

local function slotItem(slotName)
	local tab = build.itemsTab
	local slot = tab.slots[slotName]
	local item = slot and slot.selItemId and slot.selItemId ~= 0 and tab.items[slot.selItemId]
	if not item then error("No hay objeto en ese hueco") end
	return item
end

-- Runas que caben en el objeto del hueco y cuánto cambia la build al ponerlas en el engarce `index`.
function api.runeOptions(args)
	local item = slotItem(args.slot)
	local count = math.max(item.itemSocketCount or 0, args.index or 1)
	local runes = {}
	for i = 1, count do runes[i] = item.runes[i] or "None" end
	local index = args.index or 1
	local baseType, specificType = item:GetSocketedAugmentTypes()
	local calcFunc, base = build.calcsTab:GetMiscCalculator()
	local cur = calcFunc({ repSlotName = args.slot, repItem = withRunes(item, runes, count) })
	local options = {}
	for name, rune in pairs(data.itemMods.Runes or {}) do
		local mod = rune[specificType] or rune[baseType]
		if not mod then
			for t in pairs(item.socketedSoulCoreTypes or {}) do
				if rune[t] and rune[t].type == "SoulCore" then mod = rune[t] break end
			end
		end
		if mod then
			local ok, res = pcall(function()
				local r = {}
				for i = 1, count do r[i] = runes[i] end
				r[index] = name
				local o = calcFunc({ repSlotName = args.slot, repItem = withRunes(item, r, count) })
				local lines = {}
				for i = 1, #mod do lines[i] = mod[i] end
				return {
					name = name, kind = mod.type, lines = lines,
					dps = rel(dpsOf(o), dpsOf(cur)), ehp = rel(o.TotalEHP or 0, cur.TotalEHP or 0),
					life = (o.Life or 0) - (cur.Life or 0), es = (o.EnergyShield or 0) - (cur.EnergyShield or 0),
					res = resSum(o) - resSum(cur),
				}
			end)
			if ok and res then options[#options + 1] = res end
		end
	end
	return { sockets = item.itemSocketCount or 0, runes = runes, index = index, options = options }
end

-- ---------- Datos para el simulador de crafteo ----------
-- Mods de prefijo/sufijo (Data/ModItem.lua), profanados (ModVeiled), bases de equipo y esencias.
local CRAFT_TYPES = { Helmet = true, ["Body Armour"] = true, Gloves = true, Boots = true, Shield = true, Buckler = true,
	Focus = true, Quiver = true, Amulet = true, Ring = true, Belt = true, Bow = true, Crossbow = true, Wand = true,
	Staff = true, Sceptre = true, ["One Hand Mace"] = true, ["Two Hand Mace"] = true, Spear = true, Flail = true,
	Talisman = true, ["One Hand Sword"] = true, ["Two Hand Sword"] = true, ["One Hand Axe"] = true, ["Two Hand Axe"] = true,
	Dagger = true, Claw = true }

local function modEntry(id, m, desecrated)
	local lines = {}
	for i = 1, #m do lines[i] = m[i] end
	return { id = id, t = m.type == "Prefix" and "P" or "S", affix = m.affix, lvl = m.level or 1, group = m.group,
		lines = lines, wk = m.weightKey or {}, wv = m.weightVal or {}, tags = m.modTags or {}, des = desecrated or nil }
end

-- Runas y núcleos con sus líneas por tipo de objeto (para el price check).
function api.runeList()
	local out = {}
	for name, rune in pairs(data.itemMods.Runes or {}) do
		local types, kind = {}, nil
		for t, m in pairs(rune) do
			local lines = {}
			for i = 1, #m do lines[i] = m[i] end
			if #lines > 0 then types[t] = lines end
			kind = kind or m.type
		end
		if next(types) then out[#out + 1] = { name = name, kind = kind, types = types } end
	end
	return out
end

function api.craftData(args)
	local mods = {}
	for id, m in pairs(data.itemMods.Item) do
		if m.type == "Prefix" or m.type == "Suffix" then mods[#mods + 1] = modEntry(id, m) end
	end
	for id, m in pairs(data.itemMods.Desecrated or {}) do
		if (m.type == "Prefix" or m.type == "Suffix") and not id:find("Jewel") then mods[#mods + 1] = modEntry(id, m, true) end
	end
	local bases = {}
	for name, b in pairs(data.itemBases) do
		if CRAFT_TYPES[b.type] and not b.hidden then
			local tags = {}
			for t in pairs(b.tags or {}) do tags[#tags + 1] = t end
			bases[#bases + 1] = { name = name, type = b.type, sub = b.subType, tags = tags, implicit = b.implicit,
				lvl = b.req and b.req.level or 1 }
		end
	end
	-- Esencias: mod por tipo de objeto. Los exclusivos (no están en ModItem) llevan su texto aquí.
	local essences = {}
	local typeOf = args.essenceTypes or {}
	for key, e in pairs(data.essences) do
		local map = {}
		for itemType, modId in pairs(e.mods or {}) do
			local m = data.itemMods.Item[modId] or data.itemMods.Exclusive[modId]
			if m then
				local lines = {}
				for i = 1, #m do lines[i] = m[i] end
				local t = m.type
				if t ~= "Prefix" and t ~= "Suffix" then
					-- Mismo grupo que un mod normal -> mismo tipo; si no, el que diga el juego.
					t = typeOf[modId]
					if not t then
						for _, o in pairs(data.itemMods.Item) do
							if o.group == m.group and (o.type == "Prefix" or o.type == "Suffix") then t = o.type break end
						end
					end
				end
				map[itemType] = { id = modId, t = t == "Suffix" and "S" or "P", group = m.group, lines = lines, lvl = m.level or 1 }
			end
		end
		essences[#essences + 1] = { id = key, name = e.name, type = e.type, lvl = e.tierLevel, mods = map }
	end
	return { mods = mods, bases = bases, essences = essences }
end

-- Gemas de la build por skill set (las guías de leveo suelen tener uno por etapa), con el tier que
-- decide qué Uncut Gem hace falta para tallarlas: habilidad, soporte o espíritu (persistentes).
function api.gemPlan()
	local tab = build.skillsTab
	local sets = {}
	for _, id in ipairs(tab.skillSetOrderList or {}) do
		local set = tab.skillSets[id]
		if set then
			local groups = {}
			for gi, g in ipairs(set.socketGroupList or {}) do
				local gems = {}
				for _, gem in ipairs(g.gemList or {}) do
					local gd = gem.gemData
					if gd then
						local tags = gd.tags or {}
						local support = (gd.grantedEffect and gd.grantedEffect.support) and true or false
						gems[#gems + 1] = {
							name = gd.name, tier = gd.Tier or 0, level = gem.level,
							kind = support and "support" or (tags.persistent and "spirit" or "skill"),
							attr = tags.strength and "str" or tags.dexterity and "dex" or tags.intelligence and "int" or nil,
							enabled = gem.enabled ~= false,
						}
					end
				end
				if #gems > 0 then
					groups[#groups + 1] = {
						label = g.displayLabel or g.label, enabled = g.enabled ~= false,
						main = (id == tab.activeSkillSetId and gi == build.mainSocketGroup), gems = gems,
					}
				end
			end
			sets[#sets + 1] = { id = id, title = set.title or ("Set " .. id), active = id == tab.activeSkillSetId, groups = groups }
		end
	end
	return sets
end

-- ---------- Edición de la build ----------
-- Cada operación cambia la build cargada en el motor; al final se recalcula y se devuelve el
-- XML nuevo (para guardarlo en la app) y el resumen.

local function groupAt(i)
	local g = build.skillsTab.socketGroupList[i]
	if not g then error("No existe el grupo de gemas " .. tostring(i)) end
	return g
end

local function slotByName(name)
	local slot = build.itemsTab.slots[name]
	if not slot then error("No existe el hueco " .. tostring(name)) end
	return slot
end

local function newItem(raw)
	local item = new("Item", (raw or ""):gsub("\r\n", "\n"))
	if not item.base then error("No reconozco este objeto (¿está copiado del juego en inglés?)") end
	item:NormaliseQuality()
	item:BuildModList()
	return item
end

local OPS = {}
function OPS.alloc(op)
	local spec = build.spec
	local node = spec.nodes[op.id]
	if not node then error("Nodo desconocido") end
	local prev = spec.allocMode
	spec.allocMode = op.mode or 0
	if op.mode and op.mode > 0 then spec:BuildAllDependsAndPaths() end
	local ok, err = pcall(function() if not node.alloc then spec:AllocNode(node) end end)
	spec.allocMode = prev
	if op.mode and op.mode > 0 then spec:BuildAllDependsAndPaths() end
	if not ok then error(err) end
	if not node.alloc then error("Ese nodo no está conectado a tu árbol") end
end
function OPS.dealloc(op)
	local node = build.spec.nodes[op.id]
	if node and node.alloc then build.spec:DeallocNode(node) end
end
function OPS.attribute(op)
	build.spec:SwitchAttributeNode(op.id, op.index)
	build.spec:BuildAllDependsAndPaths()
end
function OPS.resetTree()
	build.spec:ResetNodes()
	build.spec:BuildAllDependsAndPaths()
end
function OPS.ascendancy(op)
	local spec = build.spec
	for id, a in pairs(spec.curClass.classes or {}) do
		if a.name == op.name then spec:SelectAscendClass(id) return end
	end
	error("Ascendencia desconocida: " .. tostring(op.name))
end
function OPS.level(op)
	build.characterLevel = math.max(1, math.min(100, math.floor(op.value)))
	build.characterLevelAutoMode = false
	if build.controls.characterLevel then build.controls.characterLevel:SetText(build.characterLevel) end
	build.configTab:BuildModList()
end
function OPS.mainGroup(op)
	groupAt(op.group)
	build.mainSocketGroup = op.group
end
function OPS.groupEnabled(op)
	groupAt(op.group).enabled = op.enabled and true or false
end
function OPS.gem(op)
	local g = groupAt(op.group)
	local gem = g.gemList[op.gem]
	if not gem then error("No existe esa gema") end
	if op.enabled ~= nil then gem.enabled = op.enabled and true or false end
	if op.level then gem.level = math.max(1, math.floor(op.level)) end
	if op.quality then gem.quality = math.max(0, math.floor(op.quality)) end
	build.skillsTab:ProcessSocketGroup(g)
end
function OPS.addGem(op)
	local g = op.group and groupAt(op.group)
	if not g then
		g = { label = "", enabled = true, gemList = {} }
		table.insert(build.skillsTab.socketGroupList, g)
	end
	local gemData = build.data.gems[op.id]
	if not gemData then
		local err
		err, gemData = build.skillsTab:FindSkillGem(op.name or "")
		if not gemData then error(err or "Gema desconocida") end
	end
	local gem = { nameSpec = gemData.name, gemId = gemData.id, level = 1, quality = 0, enabled = true,
		enableGlobal1 = true, enableGlobal2 = true, count = 1, corrupted = false, corruptLevel = 0 }
	table.insert(g.gemList, gem)
	build.skillsTab:ProcessSocketGroup(g)
	gem.level = op.level or build.skillsTab:ProcessGemLevel(gem.gemData)
	build.skillsTab:ProcessSocketGroup(g)
end
function OPS.removeGem(op)
	local g = groupAt(op.group)
	table.remove(g.gemList, op.gem)
	build.skillsTab:ProcessSocketGroup(g)
end
function OPS.removeGroup(op)
	groupAt(op.group)
	table.remove(build.skillsTab.socketGroupList, op.group)
	if build.mainSocketGroup >= op.group and build.mainSocketGroup > 1 then build.mainSocketGroup = build.mainSocketGroup - 1 end
end
function OPS.setItem(op)
	local tab = build.itemsTab
	local item = newItem(op.raw)
	if op.node then
		local slot = tab.sockets[op.node]
		if not slot then error("Ese nodo no es un engarce de joya") end
		tab:AddItem(item, true)
		slot:SetSelItemId(item.id)
	else
		local slot = slotByName(op.slot)
		if not tab:IsItemValidForSlot(item, op.slot) then error("Ese objeto no cabe en este hueco") end
		tab:AddItem(item, true)
		slot:SetSelItemId(item.id)
	end
	tab:PopulateSlots()
end
function OPS.removeItem(op)
	local tab = build.itemsTab
	local slot = op.node and tab.sockets[op.node] or slotByName(op.slot)
	if slot then slot:SetSelItemId(0) end
	tab:PopulateSlots()
end
function OPS.setRunes(op)
	local tab = build.itemsTab
	local item = slotItem(op.slot)
	local it = withRunes(item, op.runes or {}, op.sockets or math.max(#(op.runes or {}), item.itemSocketCount or 0))
	local raw = it:BuildRaw()
	local newIt = new("Item", raw)
	newIt:UpdateRunes()
	newIt:BuildModList()
	tab:AddItem(newIt, true)
	tab.slots[op.slot]:SetSelItemId(newIt.id)
	tab:PopulateSlots()
end
function OPS.weaponSet(op)
	local c = build.itemsTab.controls["weaponSwap" .. (op.set == 2 and 2 or 1)]
	if c and c.onClick then c.onClick() end
end
function OPS.notes(op)
	build.notesTab.controls.edit:SetText(tostring(op.text or ""))
end
function OPS.config(op)
	local v = op.value
	if v == json.null then v = nil end
	build.configTab.input[op.var] = v
	build.configTab:BuildModList()
end

function api.edit(args)
	for _, op in ipairs(args.ops or {}) do
		local f = OPS[op.op]
		if not f then error("Operación desconocida: " .. tostring(op.op)) end
		f(op)
	end
	build.buildFlag = true
	runCallback("OnFrame")
	return { xml = build:SaveDB("companion"), summary = api.summary() }
end

-- Build vacía de una clase (para empezar una desde cero).
function api.blank(args)
	newBuild()
	local spec = build.spec
	if args.className then
		for id, c in pairs(spec.tree.classes) do
			if c.name == args.className then spec:SelectClass(id) break end
		end
	end
	if args.ascendancy then OPS.ascendancy({ name = args.ascendancy }) end
	if args.level then OPS.level({ value = args.level }) end
	spec:BuildAllDependsAndPaths()
	build.buildFlag = true
	runCallback("OnFrame")
	return { xml = build:SaveDB("companion"), summary = api.summary() }
end

-- Clases y ascendencias del árbol cargado.
function api.classes()
	local out = {}
	for _, c in pairs(build.spec.tree.classes) do
		local asc = {}
		for i = 1, #(c.classes or {}) do if c.classes[i] then asc[#asc + 1] = c.classes[i].name end end
		out[#out + 1] = { name = c.name, ascendancies = asc }
	end
	table.sort(out, function(a, b) return a.name < b.name end)
	return out
end

-- Qué cambia al asignar (o quitar) un nodo: el nodo solo y el camino entero, como el tooltip de PoB.
function api.nodePreview(args)
	local spec = build.spec
	local node = spec.nodes[args.id]
	if not node then error("Nodo desconocido") end
	local calcFunc, base = build.calcsTab:GetMiscCalculator(build)
	local prevMode = spec.allocMode
	spec.allocMode = args.mode or 0
	if (args.mode or 0) > 0 then spec:BuildAllDependsAndPaths() end
	local okPath, effPath = pcall(function() return not node.alloc and node.path and spec:GetEffectiveAllocationPath(node) end)
	spec.allocMode = prevMode
	if (args.mode or 0) > 0 then spec:BuildAllDependsAndPaths() end
	local path = (node.alloc and node.depends) or (okPath and effPath) or node.path or {}
	local set, ids = {}, {}
	for _, n in pairs(path) do set[n] = true ids[#ids + 1] = n.id end
	local one, all
	if node.alloc then
		one = calcFunc({ removeNodes = { [node] = true } })
		if #path > 1 then all = calcFunc({ removeNodes = set }) end
	else
		if not node.path then return { alloc = false, reachable = false, path = {} } end
		one = calcFunc({ addNodes = { [node] = true } })
		if #path > 1 then all = calcFunc({ addNodes = set }) end
	end
	return {
		alloc = node.alloc and true or false, reachable = true, path = ids,
		node = diffList(base, one, build.displayStats), total = all and diffList(base, all, build.displayStats) or nil,
	}
end

-- Opciones de la pestaña Configuración que afectan a esta build (las mismas que enseña PoB).
local configList
function api.configOptions()
	configList = configList or LoadModule("Modules/ConfigOptions")
	local tab = build.configTab
	local out, section = {}, nil
	for _, v in ipairs(configList) do
		if v.section then
			section = { name = v.section, options = {} }
			out[#out + 1] = section
		elseif v.var and section and (v.type == "check" or v.type == "list" or v.type == "count" or v.type == "integer" or v.type == "countAllowZero" or v.type == "float") then
			local ctrl = tab.varControls[v.var]
			local ok, shown = pcall(function() return ctrl and ctrl:IsShown() end)
			if ok and shown then
				local list
				if v.type == "list" then
					list = {}
					for i, it in ipairs(v.list or {}) do list[i] = { val = it.val, label = clean(it.label) } end
				end
				section.options[#section.options + 1] = {
					var = v.var, type = v.type, label = (clean(v.label or v.var):gsub(":%s*$", "")),
					value = tab.input[v.var], default = v.defaultState, placeholder = tab.placeholder[v.var],
					list = list, tooltip = type(v.tooltip) == "string" and clean(v.tooltip) or nil,
				}
			end
		end
	end
	local res = {}
	for _, sec in ipairs(out) do if #sec.options > 0 then res[#res + 1] = sec end end
	return res
end

-- Gemas que se pueden añadir (para el buscador del editor).
function api.gemList()
	local out = {}
	for id, g in pairs(build.data.gems) do
		local ge = g.grantedEffect
		if ge and not ge.hidden then
			local tags = g.tags or {}
			out[#out + 1] = { id = id, name = g.name, support = ge.support and true or false,
				attr = tags.strength and "str" or tags.dexterity and "dex" or tags.intelligence and "int" or nil,
				spirit = tags.persistent and true or nil, tier = g.Tier }
		end
	end
	table.sort(out, function(a, b) return a.name < b.name end)
	return out
end

-- ---------- Cálculos: desglose transparente de la build ----------
local DMG_TYPES = { "Physical", "Lightning", "Cold", "Fire", "Chaos" }
local CALC_STATS = {
	{ "Life", "Life" }, { "EnergyShield", "EnergyShield" }, { "Mana", "Mana" }, { "Spirit", "Spirit" },
	{ "Armour", "Armour" }, { "Evasion", "Evasion" }, { "Str", "Str" }, { "Dex", "Dex" }, { "Int", "Int" },
	{ "Accuracy", "Accuracy" },
}

-- "Item:6:Crown of Insight, Feathered Tiara" -> { kind = "item", name = "Crown of Insight", where = "Helmet" }
local function sourceInfo(src)
	src = tostring(src or "")
	local kind, rest = src:match("^(%a+):?(.*)$")
	kind = kind or src
	if kind == "Item" then
		local id, name = rest:match("^(%d+):(.*)$")
		local item = id and build.itemsTab.items[tonumber(id)]
		local where
		if item then
			for sname, slot in pairs(build.itemsTab.slots or {}) do
				if slot.selItemId == item.id and not slot.nodeId then where = sname break end
			end
		end
		return { kind = "item", name = (item and item.title) or (name or rest):gsub(",.*$", ""), where = where or (item and item.type) }
	elseif kind == "Tree" then
		local node = build.spec.nodes[tonumber(rest) or -1]
		return { kind = "tree", name = node and node.dn or rest, where = node and (node.isKeystone and "keystone" or node.isNotable and "notable" or node.ascendancyName and "ascendancy" or "node") }
	elseif kind == "Skill" then
		local ge = data.skills and data.skills[rest]
		return { kind = "skill", name = (ge and ge.name) or rest }
	elseif kind == "Quest" then
		return { kind = "quest", name = rest }
	elseif kind == "Base" then
		return { kind = "base", name = "" }
	end
	return { kind = "other", name = src }
end

local function tabulate(modDB, kind, stat)
	local out = {}
	local ok, tab = pcall(modDB.Tabulate, modDB, kind, nil, stat)
	if not ok or not tab then return out end
	local merged, order = {}, {}
	for _, t in ipairs(tab) do
		local v = t.value
		if type(v) == "number" and v ~= 0 then
			local si = sourceInfo(t.mod.source)
			local key = si.kind .. "|" .. si.name
			if merged[key] then merged[key].value = merged[key].value + v
			else
				si.type = kind
				si.value = v
				merged[key] = si
				order[#order + 1] = key
			end
		end
	end
	for _, k in ipairs(order) do out[#out + 1] = merged[k] end
	table.sort(out, function(a, b) return math.abs(a.value) > math.abs(b.value) end)
	return out
end

local function moreOf(modDB, stat)
	local ok, v = pcall(modDB.More, modDB, nil, stat)
	return ok and v or 1
end

local function calcStats()
	local env = build.calcsTab.mainEnv
	local modDB = env.player.modDB
	local out = env.player.output
	local list = {}
	for _, st in ipairs(CALC_STATS) do
		local stat, outKey = st[1], st[2]
		local sources = {}
		for _, kind in ipairs({ "BASE", "INC", "MORE" }) do
			for _, x in ipairs(tabulate(modDB, kind, stat)) do sources[#sources + 1] = x end
		end
		list[#list + 1] = {
			stat = stat, base = modDB:Sum("BASE", nil, stat), inc = modDB:Sum("INC", nil, stat),
			more = moreOf(modDB, stat), sources = sources,
			total = (type(out[outKey]) == "number" and out[outKey] ~= 0 and out[outKey]) or (out.MainHand and type(out.MainHand[outKey]) == "number" and out.MainHand[outKey]) or out[outKey] or 0,
		}
	end
	return list
end

local function calcDamage()
	local out = build.calcsTab.mainOutput or {}
	-- Los ataques guardan el daño por mano.
	local o = out
	if out.MainHand and (out.MainHand.AverageHit or 0) > 0 then o = out.MainHand end
	local list = {}
	local sum = 0
	for _, t in ipairs(DMG_TYPES) do
		local mn = o[t .. "Min"] or o[t .. "StoredHitMin"] or 0
		local mx = o[t .. "Max"] or o[t .. "StoredHitMax"] or 0
		local avg = o[t .. "HitAverage"] or ((mn + mx) / 2)
		sum = sum + avg
		list[#list + 1] = { type = t, min = mn, max = mx, avg = avg }
	end
	return { types = list, total = sum, average = o.AverageHit or out.AverageHit or sum, hand = (o ~= out) or nil }
end

local function calcDefence()
	local out = build.calcsTab.mainOutput or {}
	local eleMax
	for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do
		local v = out[el .. "MaximumHitTaken"]
		if type(v) == "number" and (not eleMax or v < eleMax) then eleMax = v end
	end
	return {
		life = out.Life or 0, es = out.EnergyShield or 0, ward = out.Ward or 0, mana = out.Mana or 0,
		ehp = out.TotalEHP or 0, pdr = out.PhysicalDamageReduction or 0, evade = out.EvadeChance or 0,
		block = out.EffectiveBlockChance or 0, spellBlock = out.EffectiveSpellBlockChance or 0,
		deflect = out.DeflectChance or 0,
		maxPhys = out.PhysicalMaximumHitTaken or 0, maxEle = eleMax or 0, maxChaos = out.ChaosMaximumHitTaken or 0,
	}
end

-- Líneas de mods que el motor no entiende (no cuentan en los cálculos).
local function unparsed()
	local total, bad = 0, {}
	for sname, slot in pairs(build.itemsTab.slots or {}) do
		local item = slot.selItemId and slot.selItemId ~= 0 and build.itemsTab.items[slot.selItemId]
		if item and (not slot.nodeId or build.spec.allocNodes[slot.nodeId]) and not slot.weaponSet2 then
			for _, key in ipairs({ "implicitModLines", "explicitModLines", "enchantModLines", "runeModLines" }) do
				for _, l in ipairs(item[key] or {}) do
					total = total + 1
					-- Las líneas de propiedades ("Attacks per Second: 1.3") no son mods.
					if l.extra and not tostring(l.line):match("^[%a ]+: [%d%.%%]+$") then bad[#bad + 1] = { where = item.title or item.baseName or sname, line = clean(l.line) } end
				end
			end
		end
	end
	for _, node in pairs(build.spec.allocNodes or {}) do
		for _, m in ipairs(node.mods or {}) do
			total = total + 1
			if m.extra then bad[#bad + 1] = { where = node.dn, line = clean(m.line or "") } end
		end
	end
	return { total = total, bad = bad }
end

function api.calcs()
	return {
		mainSkill = mainSkillName(), damage = calcDamage(), stats = calcStats(), defence = calcDefence(),
		unparsed = unparsed(),
	}
end

local function recalc()
	build.buildFlag = true
	runCallback("OnFrame")
	local out = build.calcsTab.mainOutput or {}
	return { dps = out.FullDPS and out.FullDPS > 0 and out.FullDPS or out.CombinedDPS or out.TotalDPS or 0, ehp = out.TotalEHP or 0 }
end

-- Curva de nivel de gema y de personaje y escenarios "¿y si…?". Cambia la build del motor y la deja como estaba.
function api.whatIf()
	local saved = build:SaveDB("companion")
	local ok, res = pcall(function()
		local r = { gem = {}, char = {}, scenarios = {} }
		local base = recalc()
		r.base = base
		-- gema principal
		local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
		local gem
		for _, x in ipairs(g and g.gemList or {}) do
			if x.gemData and not (x.gemData.grantedEffect and x.gemData.grantedEffect.support) and x.enabled ~= false then gem = x break end
		end
		if gem then
			local lv0 = gem.level
			r.gemName = gem.gemData.name
			r.gemLevel = lv0
			for _, lv in ipairs({ lv0 - 2, lv0 - 1, lv0, lv0 + 1, lv0 + 2, lv0 + 3, lv0 + 5, lv0 + 8 }) do
				if lv >= 1 and lv <= 40 then
					gem.level = lv
					build.skillsTab:ProcessSocketGroup(g)
					local x = recalc()
					r.gem[#r.gem + 1] = { level = lv, dps = x.dps, ehp = x.ehp }
				end
			end
			gem.level = lv0
			build.skillsTab:ProcessSocketGroup(g)
		end
		-- nivel de personaje
		local L0 = build.characterLevel
		local auto = build.characterLevelAutoMode
		build.characterLevelAutoMode = false
		for _, L in ipairs({ 60, 70, 80, 85, 90, 95, 100 }) do
			build.characterLevel = L
			build.configTab:BuildModList()
			local x = recalc()
			r.char[#r.char + 1] = { level = L, dps = x.dps, ehp = x.ehp }
		end
		build.characterLevel = L0
		build.characterLevelAutoMode = auto
		r.charLevel = L0
		build.configTab:BuildModList()
		-- escenarios de configuración
		local input = build.configTab.input
		local SCEN = {
			{ id = "mob", set = { enemyIsBoss = "None", enemyFireResist = 0, enemyColdResist = 0, enemyLightningResist = 0, enemyChaosResist = 0 } },
			{ id = "boss", set = { enemyIsBoss = "Boss" } },
			{ id = "pinnacle", set = { enemyIsBoss = "Pinnacle" } },
			{ id = "uber", set = { enemyIsBoss = "Uber" } },
			{ id = "noCharges", set = { usePowerCharges = false, useFrenzyCharges = false, useEnduranceCharges = false, buffOnslaught = false } },
			{ id = "fullCharges", set = { usePowerCharges = true, useFrenzyCharges = true, useEnduranceCharges = true, buffOnslaught = true, conditionEnemyShocked = true } },
		}
		for _, sc in ipairs(SCEN) do
			local prev = {}
			for k, v in pairs(sc.set) do prev[k] = { input[k] }; input[k] = v end
			build.configTab:BuildModList()
			local x = recalc()
			for k, p in pairs(prev) do input[k] = p[1] end
			r.scenarios[#r.scenarios + 1] = { id = sc.id, dps = x.dps, ehp = x.ehp }
		end
		return r
	end)
	loadBuildFromXML(saved, "Build")
	if not ok then error(res) end
	return res
end

-- DPS de cada grupo si fuera la habilidad principal y cuánto aporta cada soporte (al quitarlo).
-- Cambia la build del motor y la deja como estaba.
function api.gemInsights()
	local saved = build:SaveDB("companion")
	local ok, res = pcall(function()
		local list = build.skillsTab.socketGroupList or {}
		local main0 = build.mainSocketGroup
		local groups, supports = {}, {}
		local function hasActive(g)
			for _, x in ipairs(g.gemList or {}) do
				if x.gemData and not (x.gemData.grantedEffect and x.gemData.grantedEffect.support) then return true end
			end
		end
		for i, g in ipairs(list) do
			if g.enabled ~= false and hasActive(g) then
				build.mainSocketGroup = i
				local base = recalc().dps
				groups[#groups + 1] = { group = i, dps = base }
				-- Grupos sin daño propio (auras, buffs): los soportes se miden con la habilidad principal.
				if base <= 0 then
					build.mainSocketGroup = main0
					base = recalc().dps
				end
				local sup = {}
				for k, x in ipairs(g.gemList or {}) do
					local isSup = x.gemData and x.gemData.grantedEffect and x.gemData.grantedEffect.support
					if isSup and x.enabled ~= false and base > 0 then
						x.enabled = false
						build.skillsTab:ProcessSocketGroup(g)
						local d = recalc().dps
						x.enabled = true
						build.skillsTab:ProcessSocketGroup(g)
						sup[#sup + 1] = { gem = k, pct = (base - d) / base * 100 }
					end
				end
				supports[#supports + 1] = { group = i, list = sup }
			end
		end
		build.mainSocketGroup = main0
		return { groups = groups, supports = supports }
	end)
	loadBuildFromXML(saved, "Build")
	if not ok then error(res) end
	return res
end

function api.ping() return "pong" end

function api.treeGeometry() return treeGeometry() end

function companion_dispatch()
	local req = json.decode(__companion_in)
	local fn = api[req.fn]
	if not fn then return json.encode({ ok = false, error = "Función desconocida: " .. tostring(req.fn) }) end
	local ok, res = pcall(fn, req.args or {})
	if ok then return json.encode({ ok = true, result = res }) end
	return json.encode({ ok = false, error = tostring(res) })
end
