import React, { useState, useEffect, useMemo } from 'react';
import {
  UtensilsCrossed,
  Plus,
  CheckCircle2,
  X,
  Trash2,
  Edit3,
  Calculator,
  TrendingUp,
} from 'lucide-react';
import { RawIngredient, RoomServiceDish, UserProfile } from '../types';
import { AppStorage } from '../services/storage';
import { formatCurrency } from '../utils/costCalculations';

interface RoomServiceCostingManagerProps {
  ingredients: RawIngredient[];
  currentUser: UserProfile;
}

const DISH_CATEGORIES: RoomServiceDish['category'][] = [
  'Room Service Mains',
  'Biryani & Rice',
  'Sandwiches & Burgers',
  'Appetizers & Snacks',
  'Desserts & Beverages',
];

const COMMON_UNITS = ['pieces', 'kg', 'g', 'L', 'ml', 'slices', 'pack', 'portion'];

function recalculateDishFinancials(dish: RoomServiceDish): RoomServiceDish {
  const normalizedIngredients = dish.ingredients.map((row) => {
    const qty = Number.isFinite(row.quantity) && row.quantity >= 0 ? row.quantity : 0;
    const explicitUnitCost =
      row.unitCostAED !== undefined && Number.isFinite(row.unitCostAED)
        ? row.unitCostAED
        : qty > 0
        ? parseFloat((row.costAED / qty).toFixed(2))
        : 0;
    const lineCost = parseFloat((qty * explicitUnitCost).toFixed(2));
    return {
      ...row,
      quantity: qty,
      subUnitsUsed: qty,
      unitCostAED: explicitUnitCost,
      costAED: lineCost,
    };
  });

  const directIngredientsCost = normalizedIngredients.reduce((sum, item) => sum + item.costAED, 0);
  const prepLabor = Number.isFinite(dish.prepLaborCostAED) ? Math.max(0, dish.prepLaborCostAED) : 0;
  const utilityOverhead = Number.isFinite(dish.utilityOverheadAED) ? Math.max(0, dish.utilityOverheadAED) : 0;
  const sellingPrice = Number.isFinite(dish.sellingPriceAED) ? Math.max(0, dish.sellingPriceAED) : 0;

  const totalDishCostAED = parseFloat((directIngredientsCost + prepLabor + utilityOverhead).toFixed(2));
  const actualFoodCostPercent =
    sellingPrice > 0 ? parseFloat(((directIngredientsCost / sellingPrice) * 100).toFixed(1)) : 0;
  const grossMarginAED = parseFloat((sellingPrice - totalDishCostAED).toFixed(2));
  const marginPercent =
    sellingPrice > 0 ? parseFloat(((grossMarginAED / sellingPrice) * 100).toFixed(1)) : 0;

  return {
    ...dish,
    ingredients: normalizedIngredients,
    prepLaborCostAED: prepLabor,
    utilityOverheadAED: utilityOverhead,
    totalDishCostAED,
    sellingPriceAED: sellingPrice,
    actualFoodCostPercent,
    grossMarginAED,
    marginPercent,
  };
}

export const RoomServiceCostingManager: React.FC<RoomServiceCostingManagerProps> = ({
  ingredients,
  currentUser,
}) => {
  const [dishes, setDishes] = useState<RoomServiceDish[]>(() =>
    AppStorage.getRoomServiceDishes().map(recalculateDishFinancials)
  );
  const [selectedDishId, setSelectedDishId] = useState<string>(() => {
    const initial = AppStorage.getRoomServiceDishes();
    return initial[0]?.id || 'rs_biryani';
  });
  const [portionsMultiplier, setPortionsMultiplier] = useState<number>(1);
  const [toastText, setToastText] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add ingredient form for currently selected dish
  const [newIngName, setNewIngName] = useState<string>('');
  const [newIngQty, setNewIngQty] = useState<string>('1');
  const [newIngUnit, setNewIngUnit] = useState<string>('pieces');
  const [newIngUnitCost, setNewIngUnitCost] = useState<string>('5.00');

  // Create / Edit Dish Modal
  const [dishModalOpen, setDishModalOpen] = useState<boolean>(false);
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [draftCategory, setDraftCategory] = useState<RoomServiceDish['category']>('Room Service Mains');
  const [draftDescription, setDraftDescription] = useState<string>('');
  const [draftSellingPrice, setDraftSellingPrice] = useState<string>('48.00');
  const [draftPrepLabor, setDraftPrepLabor] = useState<string>('3.50');
  const [draftUtility, setDraftUtility] = useState<string>('0.80');
  const [draftIngredients, setDraftIngredients] = useState<RoomServiceDish['ingredients']>([]);

  useEffect(() => {
    if (!toastText) return;
    const t = setTimeout(() => setToastText(null), 4000);
    return () => clearTimeout(t);
  }, [toastText]);

  const activeDish = useMemo(
    () => dishes.find((d) => d.id === selectedDishId) || dishes[0] || null,
    [dishes, selectedDishId]
  );

  const persistDish = (updatedDish: RoomServiceDish) => {
    const stamped: RoomServiceDish = recalculateDishFinancials({
      ...updatedDish,
      updatedBy: currentUser.name,
      updatedAt: new Date().toISOString(),
    });
    AppStorage.saveRoomServiceDish(stamped);
    setDishes(AppStorage.getRoomServiceDishes().map(recalculateDishFinancials));
    return stamped;
  };

  const handleIngredientSuggestionSelect = (typedValue: string) => {
    setNewIngName(typedValue);
    const match = ingredients.find(
      (i) => i.name.toLowerCase() === typedValue.trim().toLowerCase()
    );
    if (match) {
      setNewIngUnit(match.subUnitName || match.unit || 'kg');
      const suggestedUnitCost =
        match.subUnitCostAED ??
        (match.subUnitsPerPackage && match.subUnitsPerPackage > 0
          ? parseFloat((match.costPerUnit / match.subUnitsPerPackage).toFixed(2))
          : match.costPerUnit);
      setNewIngUnitCost(suggestedUnitCost.toFixed(2));
    }
  };

  const handleAddIngredientToActiveDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDish) return;
    const cleanName = newIngName.trim();
    const qty = parseFloat(newIngQty);
    const unitCost = parseFloat(newIngUnitCost);
    if (!cleanName || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
      return;
    }

    const updated = persistDish({
      ...activeDish,
      ingredients: [
        ...activeDish.ingredients,
        {
          ingredientId: `custom_${Date.now()}`,
          ingredientName: cleanName,
          quantity: qty,
          subUnitsUsed: qty,
          unit: newIngUnit.trim() || 'units',
          unitCostAED: unitCost,
          costAED: parseFloat((qty * unitCost).toFixed(2)),
        },
      ],
    });

    setNewIngName('');
    setNewIngQty('1');
    setNewIngUnit('pieces');
    setNewIngUnitCost('5.00');
    setToastText(`Added "${cleanName}" to ${updated.name}. Total cost: ${formatCurrency(updated.totalDishCostAED)}.`);
  };

  const handleInlineIngredientChange = (
    idx: number,
    field: 'ingredientName' | 'quantity' | 'unit' | 'unitCostAED',
    value: string
  ) => {
    if (!activeDish) return;
    const nextIngredients = activeDish.ingredients.map((row, i) => {
      if (i !== idx) return row;
      if (field === 'ingredientName') {
        return { ...row, ingredientName: value };
      }
      if (field === 'unit') {
        return { ...row, unit: value };
      }
      if (field === 'quantity') {
        const q = Math.max(0, parseFloat(value) || 0);
        const unitPrice = row.unitCostAED ?? (row.quantity > 0 ? row.costAED / row.quantity : 0);
        return {
          ...row,
          quantity: q,
          subUnitsUsed: q,
          unitCostAED: unitPrice,
          costAED: parseFloat((q * unitPrice).toFixed(2)),
        };
      }
      const uc = Math.max(0, parseFloat(value) || 0);
      return {
        ...row,
        unitCostAED: uc,
        costAED: parseFloat((row.quantity * uc).toFixed(2)),
      };
    });

    persistDish({
      ...activeDish,
      ingredients: nextIngredients,
    });
  };

  const handleRemoveIngredientRow = (idx: number) => {
    if (!activeDish) return;
    const removed = activeDish.ingredients[idx]?.ingredientName;
    const nextIngredients = activeDish.ingredients.filter((_, i) => i !== idx);
    persistDish({
      ...activeDish,
      ingredients: nextIngredients,
    });
    if (removed) {
      setToastText(`Removed "${removed}" from ${activeDish.name}.`);
    }
  };

  const handleDishOverheadChange = (
    field: 'sellingPriceAED' | 'prepLaborCostAED' | 'utilityOverheadAED',
    value: string
  ) => {
    if (!activeDish) return;
    const num = Math.max(0, parseFloat(value) || 0);
    persistDish({
      ...activeDish,
      [field]: num,
    });
  };

  const openCreateModal = () => {
    setEditingDishId(null);
    setDraftName('');
    setDraftCategory('Room Service Mains');
    setDraftDescription('');
    setDraftSellingPrice('48.00');
    setDraftPrepLabor('3.50');
    setDraftUtility('0.80');
    setDraftIngredients([
      {
        ingredientId: `custom_${Date.now()}_1`,
        ingredientName: 'Primary Protein / Main Base',
        quantity: 1,
        subUnitsUsed: 1,
        unit: 'pieces',
        unitCostAED: 6.5,
        costAED: 6.5,
      },
    ]);
    setDishModalOpen(true);
  };

  const openEditModal = (dish: RoomServiceDish) => {
    setEditingDishId(dish.id);
    setDraftName(dish.name);
    setDraftCategory(dish.category);
    setDraftDescription(dish.description || '');
    setDraftSellingPrice(dish.sellingPriceAED.toFixed(2));
    setDraftPrepLabor(dish.prepLaborCostAED.toFixed(2));
    setDraftUtility(dish.utilityOverheadAED.toFixed(2));
    setDraftIngredients(dish.ingredients.map((i) => ({ ...i })));
    setDishModalOpen(true);
  };

  const handleSaveDishModal = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draftName.trim();
    if (!cleanName) return;

    const existing = editingDishId ? dishes.find((d) => d.id === editingDishId) : undefined;
    const baseDish: RoomServiceDish = {
      id: existing?.id || `rs_${Date.now()}`,
      name: cleanName,
      category: draftCategory,
      portionYield: 1,
      ingredients: draftIngredients.filter((row) => row.ingredientName.trim().length > 0),
      prepLaborCostAED: Math.max(0, parseFloat(draftPrepLabor) || 0),
      utilityOverheadAED: Math.max(0, parseFloat(draftUtility) || 0),
      totalDishCostAED: 0,
      sellingPriceAED: Math.max(0, parseFloat(draftSellingPrice) || 0),
      targetFoodCostPercent: 28,
      actualFoodCostPercent: 0,
      grossMarginAED: 0,
      marginPercent: 0,
      description: draftDescription.trim() || `Room service dish costed by ${currentUser.name}.`,
      dietary: existing?.dietary || ['Halal'],
      imageUrl: existing?.imageUrl,
    };

    const saved = persistDish(baseDish);
    setSelectedDishId(saved.id);
    setDishModalOpen(false);
    setToastText(
      editingDishId
        ? `Updated "${saved.name}" costing (${formatCurrency(saved.totalDishCostAED)} cost · ${formatCurrency(saved.sellingPriceAED)} menu price).`
        : `Created "${saved.name}" in Room Service Costing.`
    );
  };

  const handleDeleteDish = (dishId: string) => {
    const target = dishes.find((d) => d.id === dishId);
    AppStorage.deleteRoomServiceDish(dishId);
    const remaining = AppStorage.getRoomServiceDishes().map(recalculateDishFinancials);
    setDishes(remaining);
    setConfirmDeleteId(null);
    if (selectedDishId === dishId) {
      setSelectedDishId(remaining[0]?.id || '');
    }
    if (target) {
      setToastText(`Removed "${target.name}" from Room Service Costing.`);
    }
  };

  const safePortions = Math.max(1, portionsMultiplier || 1);
  const activeDirectCost = activeDish
    ? activeDish.ingredients.reduce((sum, i) => sum + i.costAED, 0)
    : 0;

  return (
    <div className="space-y-5 pb-12">
      {/* Feedback Toast */}
      {toastText && (
        <div className="p-3.5 rounded-2xl border border-emerald-300 bg-emerald-50 text-emerald-950 flex items-center justify-between gap-2 text-xs font-bold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{toastText}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastText(null)}
            className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#192A24] tracking-tight flex items-center gap-2.5">
            <UtensilsCrossed className="w-6 h-6 text-[#236B50] shrink-0" />
            <span>Room Service Costing</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6F66] mt-0.5">
            Add dishes, enter ingredients and AED unit costs directly, and price room service margins for Crystal Plaza Hotel.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 min-h-[44px] bg-[#236B50] hover:bg-[#1C5740] active:scale-[0.99] text-white rounded-xl text-xs font-extrabold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New Room Service Dish</span>
        </button>
      </div>

      {/* Dish Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {dishes.map((dish) => {
          const isSelected = activeDish?.id === dish.id;
          return (
            <button
              key={dish.id}
              type="button"
              onClick={() => {
                setSelectedDishId(dish.id);
                setConfirmDeleteId(null);
              }}
              className={`px-3.5 py-2.5 min-h-[44px] rounded-2xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 shrink-0 border ${
                isSelected
                  ? 'bg-[#236B50] text-white border-[#236B50] shadow-xs'
                  : 'bg-white hover:bg-[#F6FAF8] text-[#192A24] border-[#D5E5DE]'
              }`}
            >
              <span className="truncate max-w-[190px]">{dish.name}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isSelected ? 'text-[#CBE7DC]' : 'text-[#5A6F66]'
                }`}
              >
                {formatCurrency(dish.sellingPriceAED)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Empty State */}
      {!activeDish && (
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-10 text-center space-y-3">
          <Calculator className="w-10 h-10 text-[#236B50] mx-auto" />
          <h2 className="text-base font-extrabold text-[#192A24]">No Room Service Dishes Configured</h2>
          <p className="text-xs text-[#5A6F66] max-w-md mx-auto">
            Create your first Room Service dish and enter its ingredients, unit prices, and selling price to calculate margins.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 min-h-[44px] bg-[#236B50] text-white rounded-xl text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Dish</span>
          </button>
        </div>
      )}

      {/* Active Dish Workbench */}
      {activeDish && (
        <div className="bg-white border border-[#E2ECE7] rounded-3xl p-4 sm:p-6 shadow-xs space-y-5">
          {/* Dish Title & Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E2ECE7]">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              {activeDish.imageUrl && (
                <img
                  src={activeDish.imageUrl}
                  alt={activeDish.name}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-[#D5E5DE] shrink-0"
                />
              )}
              <div className="min-w-0 space-y-1">
                <h2 className="font-extrabold text-base sm:text-lg text-[#192A24] leading-snug">
                  {activeDish.name}
                </h2>
                <div className="text-[11px] font-semibold text-[#5A6F66]">
                  {activeDish.category} &middot; {activeDish.ingredients.length} ingredients
                  {activeDish.updatedBy ? ` · Updated by ${activeDish.updatedBy}` : ''}
                </div>
                {activeDish.description && (
                  <p className="text-xs text-[#5A6F66] max-w-2xl">{activeDish.description}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-2 bg-[#F8FAF9] px-3 py-1.5 min-h-[44px] rounded-xl border border-[#D5E5DE]">
                <label htmlFor="rs-portion-mult" className="text-xs font-bold text-[#192A24]">
                  Portions
                </label>
                <input
                  id="rs-portion-mult"
                  type="number"
                  min={1}
                  max={500}
                  value={safePortions}
                  onChange={(e) => setPortionsMultiplier(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-16 bg-white border border-[#D5E5DE] rounded-lg px-2 py-1 text-xs font-black font-mono tabular-nums text-center text-[#192A24] focus:outline-none focus:border-[#236B50]"
                />
              </div>

              <button
                type="button"
                onClick={() => openEditModal(activeDish)}
                className="px-3.5 py-2 min-h-[44px] bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Dish Info</span>
              </button>

              {confirmDeleteId === activeDish.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDeleteDish(activeDish.id)}
                    className="px-3 py-2 min-h-[44px] bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-3 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeDish.id)}
                  className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  aria-label={`Delete ${activeDish.name}`}
                  title="Delete dish"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-3.5 sm:p-4 bg-[#F8FAF9] rounded-2xl border border-[#E2ECE7]">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">
                Ingredients Cost {safePortions > 1 ? `(${safePortions}x)` : ''}
              </div>
              <div className="text-lg sm:text-xl font-black text-[#192A24] mt-1 font-mono tabular-nums">
                {formatCurrency(activeDirectCost * safePortions)}
              </div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5 font-mono tabular-nums">
                {formatCurrency(activeDirectCost)} per portion
              </div>
            </div>

            <div className="p-3.5 sm:p-4 bg-[#F8FAF9] rounded-2xl border border-[#E2ECE7]">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">
                Total Dish Cost {safePortions > 1 ? `(${safePortions}x)` : ''}
              </div>
              <div className="text-lg sm:text-xl font-black text-[#236B50] mt-1 font-mono tabular-nums">
                {formatCurrency(activeDish.totalDishCostAED * safePortions)}
              </div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5 font-mono tabular-nums">
                Includes {formatCurrency(activeDish.prepLaborCostAED + activeDish.utilityOverheadAED)} labor &amp; prep
              </div>
            </div>

            <div className="p-3.5 sm:p-4 bg-[#F8FAF9] rounded-2xl border border-[#E2ECE7]">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">
                Menu Selling Price {safePortions > 1 ? `(${safePortions}x)` : ''}
              </div>
              <div className="text-lg sm:text-xl font-black text-emerald-800 mt-1 font-mono tabular-nums">
                {formatCurrency(activeDish.sellingPriceAED * safePortions)}
              </div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5 font-mono tabular-nums">
                {formatCurrency(activeDish.sellingPriceAED)} per order
              </div>
            </div>

            <div className="p-3.5 sm:p-4 bg-[#EBF5F0] rounded-2xl border border-[#B8DFC9]">
              <div className="text-[10px] font-bold text-[#236B50] uppercase tracking-wider flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Food Cost &amp; Profit</span>
              </div>
              <div className="text-lg sm:text-xl font-black text-[#236B50] mt-1 font-mono tabular-nums">
                {activeDish.actualFoodCostPercent.toFixed(1)}%
              </div>
              <div className="text-[11px] text-[#236B50] font-bold mt-0.5 font-mono tabular-nums">
                +{formatCurrency(activeDish.grossMarginAED * safePortions)} profit ({activeDish.marginPercent.toFixed(1)}% margin)
              </div>
            </div>
          </div>

          {/* Direct Dish Pricing & Overhead Controls */}
          <div className="p-4 bg-[#F8FAF9] rounded-2xl border border-[#D5E5DE] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                Menu Selling Price (AED)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={activeDish.sellingPriceAED}
                onChange={(e) => handleDishOverheadChange('sellingPriceAED', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-black font-mono tabular-nums text-emerald-800 focus:outline-none focus:border-[#236B50]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                Prep Labor Cost (AED / portion)
              </label>
              <input
                type="number"
                min="0"
                step="0.1"
                value={activeDish.prepLaborCostAED}
                onChange={(e) => handleDishOverheadChange('prepLaborCostAED', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold font-mono tabular-nums text-[#192A24] focus:outline-none focus:border-[#236B50]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                Packaging &amp; Utility Cost (AED / portion)
              </label>
              <input
                type="number"
                min="0"
                step="0.1"
                value={activeDish.utilityOverheadAED}
                onChange={(e) => handleDishOverheadChange('utilityOverheadAED', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold font-mono tabular-nums text-[#192A24] focus:outline-none focus:border-[#236B50]"
              />
            </div>
          </div>

          {/* Add New Ingredient Form (Self-Service for Marketing) */}
          <form
            onSubmit={handleAddIngredientToActiveDish}
            className="p-4 bg-[#FAFDFB] rounded-2xl border border-[#D5E5DE] space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                Add Ingredient &amp; Costing (1 Portion)
              </h3>
              <span className="text-[11px] text-[#5A6F66]">
                Type any ingredient, quantity, unit, and unit price in AED
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                  Ingredient Name
                </label>
                <input
                  type="text"
                  list="rs-ingredient-presets"
                  placeholder="e.g. Basmati Rice, Fresh Chicken, Saffron..."
                  value={newIngName}
                  onChange={(e) => handleIngredientSuggestionSelect(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[40px] bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-semibold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                />
                <datalist id="rs-ingredient-presets">
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 sm:col-span-4 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={newIngQty}
                    onChange={(e) => setNewIngQty(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-white border border-[#D5E5DE] rounded-xl px-2.5 py-2 text-xs font-mono tabular-nums font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                    Unit
                  </label>
                  <input
                    type="text"
                    list="rs-unit-presets"
                    value={newIngUnit}
                    onChange={(e) => setNewIngUnit(e.target.value)}
                    placeholder="kg / pcs"
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-white border border-[#D5E5DE] rounded-xl px-2.5 py-2 text-xs font-semibold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                  <datalist id="rs-unit-presets">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="sm:col-span-3 flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                    Unit Cost (AED)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newIngUnitCost}
                    onChange={(e) => setNewIngUnitCost(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-white border border-[#D5E5DE] rounded-xl px-2.5 py-2 text-xs font-mono tabular-nums font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 min-h-[44px] sm:min-h-[40px] bg-[#236B50] hover:bg-[#1C5740] text-white rounded-xl text-xs font-extrabold transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </form>

          {/* Editable Ingredients Cost Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#192A24] uppercase tracking-wider">
                Ingredient Cost Breakdown (Editable)
              </h3>
              <span className="text-[11px] text-[#5A6F66] font-mono tabular-nums">
                Subtotal: {formatCurrency(activeDirectCost)} / portion
              </span>
            </div>

            {/* Mobile Card List (< md) */}
            <div className="space-y-2.5 md:hidden">
              {activeDish.ingredients.map((row, idx) => {
                const unitCost =
                  row.unitCostAED ??
                  (row.quantity > 0 ? parseFloat((row.costAED / row.quantity).toFixed(2)) : 0);
                return (
                  <div
                    key={`${row.ingredientId}_${idx}`}
                    className="p-3.5 rounded-2xl border border-[#D5E5DE] bg-[#FAFDFB] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={row.ingredientName}
                        onChange={(e) =>
                          handleInlineIngredientChange(idx, 'ingredientName', e.target.value)
                        }
                        aria-label="Ingredient name"
                        className="flex-1 bg-white border border-[#D5E5DE] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveIngredientRow(idx)}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        aria-label={`Remove ${row.ingredientName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <span className="text-[10px] font-bold text-[#5A6F66] block mb-0.5">
                          Qty
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            handleInlineIngredientChange(idx, 'quantity', e.target.value)
                          }
                          className="w-full bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums font-bold text-[#192A24]"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-[#5A6F66] block mb-0.5">
                          Unit
                        </span>
                        <input
                          type="text"
                          value={row.unit}
                          onChange={(e) =>
                            handleInlineIngredientChange(idx, 'unit', e.target.value)
                          }
                          className="w-full bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-semibold text-[#192A24]"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-[#5A6F66] block mb-0.5">
                          Unit AED
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={unitCost}
                          onChange={(e) =>
                            handleInlineIngredientChange(idx, 'unitCostAED', e.target.value)
                          }
                          className="w-full bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums font-bold text-[#192A24]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-[#E2ECE7] text-xs">
                      <span className="text-[#5A6F66]">Line Cost ({safePortions}x):</span>
                      <span className="font-mono tabular-nums font-black text-[#236B50]">
                        {formatCurrency(row.costAED * safePortions)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-[#D5E5DE]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAF9] text-[#5A6F66] font-bold text-[10px] uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Ingredient</th>
                    <th className="py-2.5 px-3 w-28">Quantity</th>
                    <th className="py-2.5 px-3 w-28">Unit</th>
                    <th className="py-2.5 px-3 w-36">Unit Cost (AED)</th>
                    <th className="py-2.5 px-3 text-right">
                      Line Cost {safePortions > 1 ? `(${safePortions}x)` : '(AED)'}
                    </th>
                    <th className="py-2.5 px-3 w-14 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2ECE7]">
                  {activeDish.ingredients.map((row, idx) => {
                    const unitCost =
                      row.unitCostAED ??
                      (row.quantity > 0 ? parseFloat((row.costAED / row.quantity).toFixed(2)) : 0);
                    return (
                      <tr key={`${row.ingredientId}_${idx}`} className="hover:bg-[#F6FAF8] transition-colors">
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.ingredientName}
                            onChange={(e) =>
                              handleInlineIngredientChange(idx, 'ingredientName', e.target.value)
                            }
                            aria-label="Ingredient name"
                            className="w-full bg-white border border-[#D5E5DE] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              handleInlineIngredientChange(idx, 'quantity', e.target.value)
                            }
                            aria-label={`Quantity for ${row.ingredientName}`}
                            className="w-24 bg-white border border-[#D5E5DE] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.unit}
                            onChange={(e) =>
                              handleInlineIngredientChange(idx, 'unit', e.target.value)
                            }
                            aria-label={`Unit for ${row.ingredientName}`}
                            className="w-24 bg-white border border-[#D5E5DE] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={unitCost}
                            onChange={(e) =>
                              handleInlineIngredientChange(idx, 'unitCostAED', e.target.value)
                            }
                            aria-label={`Unit cost in AED for ${row.ingredientName}`}
                            className="w-28 bg-white border border-[#D5E5DE] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-extrabold text-[#192A24]">
                          {(row.costAED * safePortions).toFixed(2)} AED
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveIngredientRow(idx)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            aria-label={`Remove ${row.ingredientName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {activeDish.ingredients.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 px-3 text-center text-xs text-[#5A6F66]">
                        No ingredients added yet. Use the form above to add ingredients and unit prices.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Room Service Dish Modal */}
      {dishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveDishModal}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[92dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-[#D5E5DE] space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E2ECE7]">
              <div>
                <h3 className="font-extrabold text-base text-[#192A24]">
                  {editingDishId ? 'Edit Room Service Dish' : 'New Room Service Dish'}
                </h3>
                <p className="text-xs text-[#5A6F66]">
                  Define dish pricing, prep overhead, and custom ingredient costs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDishModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#192A24] mb-1">Dish Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Grilled Hammour with Saffron Rice"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full min-h-[42px] bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#192A24] mb-1">Category</label>
                  <select
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as RoomServiceDish['category'])}
                    className="w-full min-h-[42px] bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  >
                    {DISH_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#192A24] mb-1">Menu Selling Price (AED)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={draftSellingPrice}
                    onChange={(e) => setDraftSellingPrice(e.target.value)}
                    className="w-full min-h-[42px] bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold font-mono tabular-nums text-emerald-800 focus:outline-none focus:border-[#236B50]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#192A24] mb-1">Prep Labor (AED)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={draftPrepLabor}
                    onChange={(e) => setDraftPrepLabor(e.target.value)}
                    className="w-full min-h-[42px] bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold font-mono tabular-nums text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#192A24] mb-1">Utility / Packaging (AED)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={draftUtility}
                    onChange={(e) => setDraftUtility(e.target.value)}
                    className="w-full min-h-[42px] bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold font-mono tabular-nums text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#192A24] mb-1">Menu Description</label>
                <textarea
                  rows={2}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Short guest-facing description..."
                  className="w-full bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs text-[#192A24] focus:outline-none focus:border-[#236B50]"
                />
              </div>

              {/* Modal Ingredient List */}
              <div className="p-3.5 bg-[#FAFDFB] rounded-2xl border border-[#D5E5DE] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#192A24]">Ingredients &amp; Unit Costs</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftIngredients((prev) => [
                        ...prev,
                        {
                          ingredientId: `custom_${Date.now()}_${prev.length}`,
                          ingredientName: '',
                          quantity: 1,
                          subUnitsUsed: 1,
                          unit: 'kg',
                          unitCostAED: 5,
                          costAED: 5,
                        },
                      ])
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] font-bold text-[11px] cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Row</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {draftIngredients.map((row, idx) => {
                    const unitCost =
                      row.unitCostAED ??
                      (row.quantity > 0 ? parseFloat((row.costAED / row.quantity).toFixed(2)) : 0);
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          placeholder="Ingredient"
                          value={row.ingredientName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, ingredientName: val } : item
                              )
                            );
                          }}
                          className="col-span-5 bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-semibold text-[#192A24]"
                        />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Qty"
                          value={row.quantity}
                          onChange={(e) => {
                            const q = Math.max(0, parseFloat(e.target.value) || 0);
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      quantity: q,
                                      subUnitsUsed: q,
                                      costAED: parseFloat((q * unitCost).toFixed(2)),
                                    }
                                  : item
                              )
                            );
                          }}
                          className="col-span-2 bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-center"
                        />
                        <input
                          type="text"
                          placeholder="Unit"
                          value={row.unit}
                          onChange={(e) => {
                            const u = e.target.value;
                            setDraftIngredients((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, unit: u } : item))
                            );
                          }}
                          className="col-span-2 bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs text-center"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="AED"
                          value={unitCost}
                          onChange={(e) => {
                            const uc = Math.max(0, parseFloat(e.target.value) || 0);
                            setDraftIngredients((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      unitCostAED: uc,
                                      costAED: parseFloat((item.quantity * uc).toFixed(2)),
                                    }
                                  : item
                              )
                            );
                          }}
                          className="col-span-2 bg-white border border-[#D5E5DE] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-center"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraftIngredients((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="col-span-1 flex items-center justify-center p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          aria-label="Remove ingredient row"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2ECE7]">
              <button
                type="button"
                onClick={() => setDishModalOpen(false)}
                className="px-4 py-2.5 min-h-[42px] bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 min-h-[42px] bg-[#236B50] hover:bg-[#1C5740] text-white rounded-xl text-xs font-extrabold shadow-xs cursor-pointer"
              >
                {editingDishId ? 'Save Dish Changes' : 'Create Dish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
