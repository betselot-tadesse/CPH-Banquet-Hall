import React, { useState, useEffect } from 'react';
import { 
  UtensilsCrossed, 
  ChefHat, 
  Plus, 
  Search, 
  AlertCircle, 
  CheckCircle2, 
  Layers, 
  X, 
  Calculator,
  Calendar,
  FileText,
  Check,
  Clock,
  Building2
} from 'lucide-react';
import { 
  RecipeMenuItem, 
  RawIngredient, 
  BookingEvent, 
  UserProfile, 
  ChefUsageItem,
  ChefPartyIngredientEntry,
  CostingMethod,
  CostingWorkflowStatus,
  HallOnlyCostingPayload
} from '../types';
import {
  computeRecipeDirectCost,
  formatCurrency,
  formatPercent,
  calculateHallFixedCost,
  HALL_FIXED_COST_PER_HOUR,
  getDefaultHallHoursForTimeSlot,
  getBookingPaymentSummary,
} from '../utils/costCalculations';
import { ChefAccountsCostingWorkflow } from './ChefAccountsCostingWorkflow';
import { PostingReportModal } from './PostingReportModal';

interface FoodCostingCalculatorProps {
  initialSubTab?: 'costing_required' | 'hall_only_costing' | 'party_calculator' | 'recipes_catalogue' | 'posting_reports';
  recipes: RecipeMenuItem[];
  ingredients: RawIngredient[];
  bookings: BookingEvent[];
  currentUser: UserProfile;
  allUsers?: UserProfile[];
  onSaveRecipe: (recipe: RecipeMenuItem) => void;
  onSaveChefUsage: (bookingId: string, logs: ChefUsageItem[], actualFoodCost: number, notes: string) => void;
  onSavePartyCosting?: (
    bookingId: string, 
    entries: ChefPartyIngredientEntry[], 
    method: CostingMethod, 
    status: CostingWorkflowStatus, 
    actualCost: number, 
    chefNotes: string, 
    arunNotes: string
  ) => void;
  onSaveHallOnlyCosting?: (bookingId: string, payload: HallOnlyCostingPayload) => void;
  onOpenA4Sheet?: (booking: BookingEvent, initialPage?: 1 | 2 | 3) => void;
}

export const FoodCostingCalculator: React.FC<FoodCostingCalculatorProps> = ({
  initialSubTab,
  recipes,
  ingredients,
  bookings,
  currentUser,
  allUsers = [],
  onSaveRecipe,
  onSaveChefUsage,
  onSavePartyCosting,
  onSaveHallOnlyCosting,
  onOpenA4Sheet,
}) => {
  const isAccounts = currentUser.role === 'accounts_executive';
  const isChef = currentUser.role === 'executive_chef';

  // Parties waiting for Accounts in STRICT FIFO order (ONLY bookings where Chef ALREADY finished fulfilling ingredients)
  const accountsCostingRequiredParties = [...bookings]
    .filter(b =>
      b.status !== 'cancelled' &&
      b.hasFoodFromHotel &&
      (b.costingStatus === 'forwarded_to_accounts' || Boolean(b.chefApproved)) &&
      !b.arunCostedAt &&
      b.costingStatus !== 'costed_by_arun' &&
      b.costingStatus !== 'approved'
    )
    .sort((a, b) => {
      const tA = new Date(a.chefApprovedAt || a.chefForwardedAt || a.partyEndedAt || a.eventDate).getTime();
      const tB = new Date(b.chefApprovedAt || b.chefForwardedAt || b.partyEndedAt || b.eventDate).getTime();
      return tA - tB;
    });

  // Completed Hall-Only bookings routed directly to Accounts (skips Chef)
  const hallOnlyPendingParties = [...bookings]
    .filter(b =>
      b.status !== 'cancelled' &&
      !b.hasFoodFromHotel &&
      (b.partyEnded || b.costingStatus === 'hall_only_pending_accounts') &&
      !b.arunCostedAt &&
      b.costingStatus !== 'costed_by_arun' &&
      b.costingStatus !== 'approved'
    )
    .sort((a, b) => {
      const tA = new Date(a.partyEndedAt || a.eventDate).getTime();
      const tB = new Date(b.partyEndedAt || b.eventDate).getTime();
      return tA - tB;
    });

  // Parties waiting for Chef (party ended confirmed by F&B Supervisor)
  const chefCostingRequiredParties = [...bookings]
    .filter(b =>
      b.status !== 'cancelled' &&
      b.hasFoodFromHotel &&
      b.partyEnded &&
      (!b.chefApproved || b.costingStatus === 'party_ended_pending_chef') &&
      b.costingStatus !== 'forwarded_to_accounts' &&
      b.costingStatus !== 'costed_by_arun' &&
      b.costingStatus !== 'approved'
    )
    .sort((a, b) => {
      const tA = new Date(a.partyEndedAt || a.eventDate).getTime();
      const tB = new Date(b.partyEndedAt || b.eventDate).getTime();
      return tA - tB;
    });

  const pendingBadgeCount = isChef 
    ? chefCostingRequiredParties.length 
    : (isAccounts ? accountsCostingRequiredParties.length : chefCostingRequiredParties.length + accountsCostingRequiredParties.length);

  // Primary sub-tabs: Costing Required (FIFO), Hall-Only Costing (Accounts), Party Calculator, Master Recipes, GL Reports
  const [activeSubTab, setActiveSubTab] = useState<'costing_required' | 'hall_only_costing' | 'party_calculator' | 'recipes_catalogue' | 'posting_reports'>(
    initialSubTab || ((isAccounts || isChef) ? 'costing_required' : 'party_calculator')
  );

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const [costingModalBooking, setCostingModalBooking] = useState<BookingEvent | null>(null);
  const [selectedPostingReportBooking, setSelectedPostingReportBooking] = useState<BookingEvent | null>(null);
  const costedPostingParties = bookings.filter(
    b => b.status !== 'cancelled' && (b.costingStatus === 'costed_by_arun' || b.postingReportGenerated)
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'warning' | 'info'; text: string } | null>(null);

  // ==========================================
  // STATE FOR 1) PARTY & BUFFET FOOD COSTING
  // ==========================================
  const foodBookings = bookings.filter(b => b.hasFoodFromHotel);
  const [selectedBookingId, setSelectedBookingId] = useState<string>(
    foodBookings[0]?.id || ''
  );
  const targetBooking = foodBookings.find(b => b.id === selectedBookingId) || foodBookings[0] || null;

  // Standalone / Quick Party Buffet Calculator State
  const [partyGuests, setPartyGuests] = useState<number>(30); // 30 guests default
  const [partyChargedPerGuest, setPartyChargedPerGuest] = useState<number>(60.00); // 60 AED package
  const [partyChefEntries, setPartyChefEntries] = useState<Array<{ id: string; ingredient: string; amountUsed: string; costAED: number; matchedIngId?: string }>>([
    { id: 'p1', ingredient: 'Fresh Farm Chicken (Carton of 26 Pieces)', amountUsed: '1 carton', costAED: 130.00, matchedIngId: 'ing_1' },
    { id: 'p2', ingredient: 'Royal Heritage Basmati Rice', amountUsed: '6 kg', costAED: 31.20, matchedIngId: 'ing_3' },
    { id: 'p3', ingredient: 'Pure Sunflower Cooking Oil', amountUsed: '1 tin (15L)', costAED: 90.00, matchedIngId: 'ing_4' },
    { id: 'p4', ingredient: 'Red Cooking Onions', amountUsed: '5 kg', costAED: 17.50, matchedIngId: 'ing_7' },
    { id: 'p5', ingredient: 'Arabic Spices & Biryani Masala Blend', amountUsed: '0.8 kg', costAED: 19.20, matchedIngId: 'ing_5' },
    { id: 'p6', ingredient: 'Fresh Arabic Khubz & Bread Buns', amountUsed: '40 pieces', costAED: 16.00, matchedIngId: 'ing_14' },
  ]);
  const [newPartyIng, setNewPartyIng] = useState('');
  const [newPartyAmount, setNewPartyAmount] = useState('');

  // Master Recipe Simulator State
  const [selectedRecipeForDetails, setSelectedRecipeForDetails] = useState<RecipeMenuItem | null>(null);

  const ingredientsMap = new Map<string, RawIngredient>(ingredients.map(i => [i.id, i]));

  const isChefRole = currentUser.role === 'executive_chef';

  // Add party ingredient row (Restricted strictly to Executive Chef Karim)
  const handleAddPartyRow = () => {
    if (!isChefRole) {
      setToastMessage({
        type: 'warning',
        text: '🔒 Access Restricted: Only Executive Chef Karim Zayani can put and log party ingredients. Arun Kumar and other staff cannot alter ingredients.',
      });
      return;
    }
    if (!newPartyIng.trim() || !newPartyAmount.trim()) return;

    // Try auto-matching with ingredients
    const matched = ingredients.find(i => 
      i.name.toLowerCase().includes(newPartyIng.toLowerCase()) || 
      newPartyIng.toLowerCase().includes(i.name.toLowerCase())
    );

    let estimatedCost = 50.00;
    if (matched) {
      if (newPartyAmount.toLowerCase().includes('carton') || newPartyAmount.toLowerCase().includes('pack')) {
        const factor = parseFloat(newPartyAmount) || 1;
        estimatedCost = (matched.packageCostAED || matched.costPerUnit) * factor;
      } else {
        const factor = parseFloat(newPartyAmount) || 1;
        estimatedCost = (matched.subUnitCostAED || (matched.costPerUnit / (matched.subUnitsPerPackage || 1))) * factor;
      }
    }

    setPartyChefEntries(prev => [
      ...prev,
      {
        id: `p_${Date.now()}`,
        ingredient: newPartyIng.trim(),
        amountUsed: newPartyAmount.trim(),
        costAED: parseFloat(estimatedCost.toFixed(2)),
        matchedIngId: matched?.id
      }
    ]);
    setNewPartyIng('');
    setNewPartyAmount('');
  };

  const handleRemovePartyRow = (id: string) => {
    if (!isChefRole) {
      setToastMessage({
        type: 'warning',
        text: '🔒 Access Restricted: Only Executive Chef Karim Zayani can remove party ingredients.',
      });
      return;
    }
    setPartyChefEntries(prev => prev.filter(e => e.id !== id));
  };

  // Party Calculator Financials
  const totalPartyIngredientsCost = partyChefEntries.reduce((s, e) => s + e.costAED, 0);
  const totalPartyDirectFoodCost = totalPartyIngredientsCost;
  const partyFoodCostPerGuest = partyGuests > 0 ? totalPartyDirectFoodCost / partyGuests : 0;
  const partyTotalBilledRevenue = partyGuests * partyChargedPerGuest;
  const partyGrossProfit = partyTotalBilledRevenue - totalPartyDirectFoodCost;
  const partyFoodCostPercent = partyTotalBilledRevenue > 0 ? (totalPartyDirectFoodCost / partyTotalBilledRevenue) * 100 : 0;
  const partyMarginPercent = partyTotalBilledRevenue > 0 ? (partyGrossProfit / partyTotalBilledRevenue) * 100 : 0;

  // Filter recipes for catalogue
  const filteredRecipes = recipes.filter(r => {
    const matchesSearch = r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          r.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'all' || r.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notice */}
      {toastMessage && (
        <div className={`p-4 rounded-2xl border flex items-center justify-between text-xs font-bold animate-in fade-in duration-200 ${
          toastMessage.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' :
          toastMessage.type === 'warning' ? 'bg-amber-50 border-amber-300 text-amber-900' :
          'bg-blue-50 border-blue-300 text-blue-900'
        }`}>
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 rounded-full hover:bg-black/5 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#192A24] font-['Plus_Jakarta_Sans'] flex items-center space-x-2.5">
            <UtensilsCrossed className="w-6 h-6 text-[#236B50]" />
            <span>
              {currentUser.role === 'executive_chef' 
                ? 'Executive Chef Food Costing & Recipe Engine' 
                : (currentUser.role === 'accounts_executive' ? 'Purchasing Costing & Food Audit (Arun)' : 'Food Costing & Recipe Calculator')}
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5A6F66] mt-0.5">
            {isAccounts
              ? 'FIFO purchasing costing queue, Banquet Party calculator, master recipes, and GL posting audits.'
              : 'Dedicated calculators for Banquet Parties / Buffets, Master Recipes Catalogue, and GL Posting Reports.'}
          </p>
        </div>

        {/* Sub-tab Navigation (horizontally scrollable on phones) */}
        <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-[#D5E5DE] shadow-xs w-full sm:w-auto overflow-x-auto no-scrollbar sm:flex-wrap">
          <button
            onClick={() => setActiveSubTab('costing_required')}
            className={`px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'costing_required'
                ? isChef ? 'bg-amber-500 text-amber-950 shadow-xs' : 'bg-purple-700 text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{isAccounts ? 'FIFO Costing (Chef Done)' : 'Costing Required'}</span>
            {pendingBadgeCount > 0 && (
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                activeSubTab === 'costing_required'
                  ? isChef ? 'bg-amber-950 text-amber-200' : 'bg-white text-purple-900'
                  : isChef ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-purple-100 text-purple-900 border border-purple-300'
              }`}>
                {pendingBadgeCount}
              </span>
            )}
          </button>

          {(isAccounts || currentUser.role === 'general_manager') && (
            <button
              onClick={() => setActiveSubTab('hall_only_costing')}
              className={`px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeSubTab === 'hall_only_costing'
                  ? 'bg-[#236B50] text-white shadow-xs'
                  : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Hall-Only Costing</span>
              {hallOnlyPendingParties.length > 0 && (
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                  activeSubTab === 'hall_only_costing'
                    ? 'bg-white text-[#192A24]'
                    : 'bg-teal-100 text-teal-900 border border-teal-300'
                }`}>
                  {hallOnlyPendingParties.length}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setActiveSubTab('party_calculator')}
            className={`px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'party_calculator'
                ? 'bg-[#236B50] text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Party &amp; Buffet</span>
          </button>

          <button
            onClick={() => setActiveSubTab('recipes_catalogue')}
            className={`px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'recipes_catalogue'
                ? 'bg-[#236B50] text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Recipes Catalogue</span>
          </button>

          <button
            onClick={() => setActiveSubTab('posting_reports')}
            className={`px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'posting_reports'
                ? 'bg-[#236B50] text-white shadow-xs'
                : 'text-[#3D5A4E] hover:bg-[#F6FAF8]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>GL Reports ({costedPostingParties.length})</span>
          </button>
        </div>
      </div>

      {/* =========================================================
          TAB 0: COSTING REQUIRED TAB (FOR ACCOUNTS AND CHEF)
          User specification:
          - "i need costing require tab for Accounts that there should be all parties forwarded from the chef waiting for the costing"
          - "from the chef side also i need new tab Costing require that completely comes on this tab after francis confirms the party ended"
          ========================================================= */}
      {activeSubTab === 'costing_required' && (
        <div className="space-y-6">
          {/* Header Banner based on Role */}
          {isChef ? (
            <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 rounded-3xl p-5 border-2 border-amber-300 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] font-black uppercase tracking-wider bg-amber-500 text-amber-950 px-2.5 py-0.5 rounded-full">
                    Chef Costing Required
                  </span>
                  <span className="text-sm font-extrabold text-amber-950">
                    Concluded Parties Forwarded from Francis D'Souza
                  </span>
                </div>
                <p className="text-xs text-amber-900 max-w-2xl">
                  These parties have concluded and Francis has confirmed their end. Executive Chef Karim must log the actual bulk quantities used (cartons, kg, liters) and stamp to forward to Accounts.
                </p>
              </div>
              <div className="text-xs font-black px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                {chefCostingRequiredParties.length} Concluded Parties Waiting
              </div>
            </div>
          ) : (
            <div className="bg-gradient-to-r from-purple-900 via-indigo-950 to-[#2A164D] text-white rounded-3xl p-5 sm:p-6 shadow-md border-2 border-purple-400/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-amber-400 text-amber-950 px-2.5 py-0.5 rounded-full">
                    Accounts FIFO Costing Queue
                  </span>
                  <span className="text-sm font-extrabold text-white">
                    Chef-Finished Food Parties Only (FIFO Order)
                  </span>
                </div>
                <p className="text-xs text-purple-200 max-w-2xl">
                  Only catered bookings where Executive Chef has already finished fulfilling ingredients appear here, ordered strictly first-in first-out by Chef completion timestamp. Completed Hall-Only events bypass Chef and go directly to the <strong>Hall-Only Costing</strong> tab.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-black px-3 py-1.5 rounded-xl bg-purple-400/30 text-purple-200 border border-purple-300/30 tabular-nums">
                  {accountsCostingRequiredParties.length} FIFO Ready
                </span>
                {hallOnlyPendingParties.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('hall_only_costing')}
                    className="text-xs font-extrabold px-3 py-1.5 rounded-xl bg-teal-400 text-teal-950 hover:bg-teal-300 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                  >
                    {hallOnlyPendingParties.length} Hall-Only Waiting &rarr;
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Cards Grid: CHEF PERSPECTIVE */}
          {(isChef || currentUser.role === 'general_manager') && (
            <div className="space-y-3">
              {currentUser.role === 'general_manager' && (
                <div className="flex items-center space-x-2 pt-2">
                  <ChefHat className="w-4 h-4 text-amber-600" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-amber-900">
                    Phase 1: Concluded Parties Awaiting Chef Karim Ingredient Usage ({chefCostingRequiredParties.length})
                  </h3>
                </div>
              )}

              {chefCostingRequiredParties.length === 0 ? (
                <div className="bg-white rounded-3xl border border-[#D5E5DE] p-8 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-[#236B50] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-extrabold text-[#192A24]">
                    All Concluded Parties Have Been Logged & Forwarded!
                  </h4>
                  <p className="text-xs text-[#5A6F66] max-w-md mx-auto">
                    There are currently no parties waiting for kitchen ingredient quantities. When Francis confirms a party has ended, it will instantly appear right here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {chefCostingRequiredParties.map(party => (
                    <div 
                      key={party.id} 
                      className="bg-white rounded-3xl border-2 border-amber-300/80 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                            Party Ended ✓
                          </span>
                          <span className="font-mono text-xs font-bold text-[#5A6F66]">
                            {party.bookingNumber}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-base font-extrabold text-[#192A24] leading-tight">
                            {party.clientName}
                          </h4>
                          <p className="text-xs text-[#5A6F66] mt-0.5">
                            {party.eventType} • <strong className="text-[#192A24]">{party.guestCount} Guests</strong>
                          </p>
                        </div>

                        <div className="bg-amber-50 rounded-2xl p-3 border border-amber-200 text-xs text-amber-950 space-y-1">
                          <div className="flex items-center justify-between font-bold">
                            <span>Event Date:</span>
                            <span className="font-mono">{party.eventDate} ({party.timeSlot})</span>
                          </div>
                          <div className="flex items-center justify-between font-bold">
                            <span>Venue / Hall:</span>
                            <span>{party.hallName}</span>
                          </div>
                          <div className="pt-1 border-t border-amber-200/60 flex items-center justify-between text-[11px] text-amber-900">
                            <span>Confirmed Ended by:</span>
                            <span className="font-bold">{party.partyEndedConfirmedBy || "Francis D'Souza"}</span>
                          </div>
                        </div>

                        {party.selectedFoodItems && party.selectedFoodItems.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase text-[#5A6F66]">
                              Guest Menu: {party.selectedMenuName || 'Selected Dishes'}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {party.selectedFoodItems.slice(0, 4).map((f, i) => (
                                <span key={i} className="text-[10px] bg-[#E8F5EE] text-[#236B50] px-2 py-0.5 rounded-md font-semibold">
                                  {f}
                                </span>
                              ))}
                              {party.selectedFoodItems.length > 4 && (
                                <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md font-bold">
                                  +{party.selectedFoodItems.length - 4} more
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2 pt-2 border-t border-[#E2ECE7]">
                        <button
                          type="button"
                          onClick={() => setCostingModalBooking(party)}
                          className="w-full py-3 sm:py-2.5 min-h-[44px] bg-amber-500 hover:bg-amber-600 active:scale-98 text-amber-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                        >
                          <UtensilsCrossed className="w-4 h-4" />
                          <span>Log Ingredient Quantities &amp; Stamp</span>
                        </button>
                        {onOpenA4Sheet && (
                          <button
                            type="button"
                            onClick={() => onOpenA4Sheet(party, 3)}
                            className="w-full py-2 min-h-[40px] sm:min-h-0 text-[11px] font-bold text-[#236B50] hover:underline flex items-center justify-center space-x-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>View Function Prospectus Sheet</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Cards Grid: ACCOUNTS PERSPECTIVE */}
          {(isAccounts || currentUser.role === 'general_manager') && (
            <div className="space-y-3 pt-4">
              {currentUser.role === 'general_manager' && (
                <div className="flex items-center space-x-2 pt-2">
                  <Calculator className="w-4 h-4 text-purple-700" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-purple-950">
                    Phase 2: Chef Vouchers Awaiting Accounts Purchasing Costing ({accountsCostingRequiredParties.length})
                  </h3>
                </div>
              )}

              {accountsCostingRequiredParties.length === 0 ? (
                <div className="bg-white rounded-3xl border border-[#D5E5DE] p-8 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-purple-100 text-purple-800 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-extrabold text-[#192A24]">
                    All Forwarded Vouchers Have Been Costed & Posted!
                  </h4>
                  <p className="text-xs text-[#5A6F66] max-w-md mx-auto">
                    No parties are currently waiting for purchasing price costing. Once Chef Karim finishes entering ingredient quantities, the parties will appear right here in Arun's queue.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {accountsCostingRequiredParties.map((party, idx) => {
                    const enteredCount = party.chefPartyEntries?.length || 0;
                    return (
                      <div 
                        key={party.id} 
                        className="bg-white rounded-3xl border-2 border-purple-300 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-200">
                              FIFO Queue #{idx + 1} • Chef Stamped
                            </span>
                            <span className="font-mono text-xs font-bold text-[#5A6F66]">
                              {party.bookingNumber}
                            </span>
                          </div>

                          <div>
                            <h4 className="text-base font-extrabold text-[#192A24] leading-tight">
                              {party.clientName}
                            </h4>
                            <p className="text-xs text-[#5A6F66] mt-0.5">
                              {party.eventType} • <strong className="text-[#192A24]">{party.guestCount} Guests</strong> • {party.hallName}
                            </p>
                          </div>

                          <div className="bg-purple-50 rounded-2xl p-3 border border-purple-200 text-xs text-purple-950 space-y-1">
                            <div className="flex items-center justify-between font-bold">
                              <span>Event Date:</span>
                              <span className="font-mono">{party.eventDate}</span>
                            </div>
                            <div className="flex items-center justify-between font-bold">
                              <span>Chef Finished (FIFO):</span>
                              <span className="font-mono text-purple-900">
                                {(party.chefApprovedAt || party.chefForwardedAt)
                                  ? new Date(party.chefApprovedAt || party.chefForwardedAt || '').toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                                  : party.eventDate}
                              </span>
                            </div>
                            <div className="pt-1 border-t border-purple-200/60 flex items-center justify-between text-[11px] text-purple-900">
                              <span>Chef Stamp Ref:</span>
                              <span className="font-mono font-bold">{party.chefStampSerial || 'CPH-STAMP-OK'}</span>
                            </div>
                          </div>

                          <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-950 flex items-center space-x-2">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                              {enteredCount > 0 
                                ? `${enteredCount} items fulfilled by Chef. Enter purchasing prices to post GL.` 
                                : 'Chef finished & forwarded. Awaiting purchasing unit prices.'}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-[#E2ECE7]">
                          <button
                            type="button"
                            onClick={() => setCostingModalBooking(party)}
                            className="w-full py-3 sm:py-2.5 min-h-[44px] bg-purple-700 hover:bg-purple-800 active:scale-98 text-white font-black text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                          >
                            <Calculator className="w-4 h-4" />
                            <span>Enter Purchase Prices &amp; Finalize Costing</span>
                          </button>
                          {onOpenA4Sheet && (
                            <button
                              type="button"
                              onClick={() => onOpenA4Sheet(party, 3)}
                              className="w-full py-2 min-h-[40px] sm:min-h-0 text-[11px] font-bold text-[#236B50] hover:underline flex items-center justify-center space-x-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>View Function Prospectus Sheet</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =========================================================
          TAB 0B: COMPLETED HALL-ONLY PARTIES FOR ACCOUNTS
          ========================================================= */}
      {activeSubTab === 'hall_only_costing' && (isAccounts || currentUser.role === 'general_manager') && (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-[#1D5440] via-[#236B50] to-[#174635] text-white rounded-3xl p-5 sm:p-6 shadow-md border border-emerald-700/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2 text-[11px] font-bold text-emerald-200 uppercase tracking-wider">
                <span>Direct Accounts Route &middot; Skips Executive Chef</span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Completed Hall-Only Bookings — Fixed &amp; Additional Costing
              </h2>
              <p className="text-xs text-emerald-100 max-w-2xl">
                Hall-Only bookings bypass the Executive Chef completely. Once F&amp;B marks a Hall-Only party completed, it arrives directly here so Accounts can verify Banquet Hall Fixed Costing (50 AED/hr) and enter any additional costs (Beverage, Decor/AV, Staffing).
              </p>
            </div>
            <div className="text-xs font-black px-3.5 py-2 rounded-xl bg-white/15 text-white border border-white/20 shrink-0 tabular-nums">
              {hallOnlyPendingParties.length} Hall-Only Pending
            </div>
          </div>

          {hallOnlyPendingParties.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#D5E5DE] p-8 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-[#236B50] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-extrabold text-[#192A24]">
                No Pending Hall-Only Costings
              </h4>
              <p className="text-xs text-[#5A6F66] max-w-md mx-auto">
                When F&amp;B Supervisor marks a completed Hall-Only booking as ended, it appears right here immediately for Hall Fixed Costing (50 AED/hr) and additional cost entry.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {hallOnlyPendingParties.map((party) => {
                const hours =
                  party.bookingHours && party.bookingHours > 0
                    ? party.bookingHours
                    : getDefaultHallHoursForTimeSlot(party.timeSlot);
                const rate =
                  party.hallCostPerHour && party.hallCostPerHour > 0
                    ? party.hallCostPerHour
                    : HALL_FIXED_COST_PER_HOUR;
                const estFixed = calculateHallFixedCost(hours, party.hallDirectCost, rate);
                const estAdditional =
                  (party.beverageCostTotal || 0) +
                  (party.decorAndAVCost || 0) +
                  (party.staffingCost || 0);
                const paySummary = getBookingPaymentSummary(party);

                return (
                  <div
                    key={party.id}
                    className="bg-white rounded-3xl border border-[#C5E5D5] p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#236B50]">
                          Hall Only &middot; Completed
                        </span>
                        <span className="font-mono font-bold text-[#5A6F66]">
                          {party.bookingNumber}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-base font-extrabold text-[#192A24] leading-tight">
                          {party.clientName}
                        </h4>
                        <p className="text-xs text-[#5A6F66] mt-0.5 tabular-nums">
                          {party.eventType} &middot; <strong className="text-[#192A24]">{party.guestCount} Guests</strong> &middot; {party.hallName}
                        </p>
                      </div>

                      <div className="bg-[#F4F8F6] rounded-2xl p-3 border border-[#DCE8E2] text-xs text-[#192A24] space-y-1 tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A6F66]">Food Costing:</span>
                          <span className="font-bold text-[#236B50]">Hall Only (No Chef)</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A6F66]">Hall Fixed ({hours}h &times; {rate}):</span>
                          <span className="font-mono font-bold">{formatCurrency(estFixed)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A6F66]">Additional Costs:</span>
                          <span className="font-mono font-bold">{formatCurrency(estAdditional)}</span>
                        </div>
                        <div className="pt-1 border-t border-[#DCE8E2] flex items-center justify-between font-bold">
                          <span>Client Bill:</span>
                          <span className="font-mono">{formatCurrency(paySummary.totalBill)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E2ECE7]">
                      <button
                        type="button"
                        onClick={() => setCostingModalBooking(party)}
                        className="w-full py-3 sm:py-2.5 min-h-[44px] bg-[#236B50] hover:bg-[#1C5740] active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                      >
                        <Building2 className="w-4 h-4" />
                        <span>Enter Hall Fixed &amp; Additional Costing</span>
                      </button>
                      {onOpenA4Sheet && (
                        <button
                          type="button"
                          onClick={() => onOpenA4Sheet(party, 3)}
                          className="w-full py-2 min-h-[40px] sm:min-h-0 text-[11px] font-bold text-[#236B50] hover:underline flex items-center justify-center space-x-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>View Banquet Sheet</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================
          CALCULATOR 1: PARTY & BUFFET FOOD COSTING CALCULATOR
          ========================================================= */}
      {activeSubTab === 'party_calculator' && (
        <div className="space-y-6">
          {/* Top Banner: User Specification Context */}
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-white rounded-3xl p-5 border border-emerald-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-black uppercase tracking-wider bg-emerald-600 text-white px-2.5 py-0.5 rounded-full">
                  Party Buffet Costing Method
                </span>
                <span className="text-sm font-extrabold text-emerald-950">Bulk General Day Usage for Entire Event</span>
              </div>
              <p className="text-xs text-emerald-800 max-w-2xl">
                Chef Karim enters the total supplies opened for the party (e.g. 1 carton of chicken, 6 kg basmati rice, 1 tin cooking oil) rather than calculating single dishes. Arun Kumar reviews and verifies the purchasing prices.
              </p>
            </div>
          </div>

          {/* Party Configuration Bar */}
          <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#192A24] mb-1">Banquet Event / Guest Count</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="10"
                  step="5"
                  value={partyGuests}
                  onChange={(e) => setPartyGuests(parseInt(e.target.value) || 30)}
                  className="w-full bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-black text-[#192A24] focus:outline-none focus:border-[#236B50]"
                />
                <span className="text-xs text-[#5A6F66] font-bold shrink-0">Guests</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#192A24] mb-1">Package Price Charged per Guest</label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="30"
                  step="5"
                  value={partyChargedPerGuest}
                  onChange={(e) => setPartyChargedPerGuest(parseFloat(e.target.value) || 60)}
                  className="w-full bg-[#F6FAF8] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-black text-emerald-800 focus:outline-none focus:border-[#236B50]"
                />
                <span className="text-xs text-[#5A6F66] font-bold shrink-0">AED / Guest</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#192A24] mb-1">Total Package Revenue</label>
              <div className="w-full bg-[#EBF3EF] border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-black text-[#192A24]">
                {formatCurrency(partyTotalBilledRevenue)} (30 Guests Minimum Policy)
              </div>
            </div>
          </div>

          {/* Party Financial Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">Total Raw Ingredients Cost</div>
              <div className="text-xl font-black text-[#192A24] mt-1.5">{formatCurrency(totalPartyIngredientsCost)}</div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5">{partyChefEntries.length} Items Logged by Chef</div>
            </div>

            <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">Direct Cost Per Guest</div>
              <div className="text-xl font-black text-[#236B50] mt-1.5">{formatCurrency(partyFoodCostPerGuest)}</div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5">Charged: {formatCurrency(partyChargedPerGuest)}</div>
            </div>

            <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">Food Gross Profit</div>
              <div className="text-xl font-black text-emerald-700 mt-1.5">+{formatCurrency(partyGrossProfit)}</div>
              <div className="text-[11px] text-emerald-800 font-bold mt-0.5">{partyMarginPercent.toFixed(1)}% Gross Margin</div>
            </div>

            <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm">
              <div className="text-[10px] font-bold text-[#5A6F66] uppercase tracking-wider">Food Cost Percentage</div>
              <div className={`text-xl font-black mt-1.5 ${partyFoodCostPercent <= 45 ? 'text-emerald-700' : 'text-amber-700'}`}>
                {partyFoodCostPercent.toFixed(1)}%
              </div>
              <div className="text-[11px] text-[#5A6F66] mt-0.5">Hotel Target: 35% - 45%</div>
            </div>
          </div>

          {/* Party Ingredients Input Table (Chef's 2 Free Fields) */}
          <div className="bg-white border border-[#E2ECE7] rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2ECE7]">
              <div>
                <h3 className="font-extrabold text-base text-[#192A24] flex items-center space-x-2">
                  <ChefHat className="w-5 h-5 text-[#236B50]" />
                  <span>Chef Karim's Party Ingredient Usage Input</span>
                </h3>
                <p className="text-xs text-[#5A6F66]">
                  Type the ingredient and amount used freely (e.g. 1 carton of chicken, 6 kg basmati rice).
                </p>
              </div>

              <span className="text-xs font-bold text-[#236B50]">
                Arun's Purchasing Price Master Catalog Connected ✓
              </span>
            </div>

            {/* Quick Add Row - Restricted to Executive Chef Karim */}
            {!isChefRole ? (
              <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex items-center space-x-3 text-amber-950 font-bold text-xs shadow-xs">
                <div className="w-8 h-8 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4 text-amber-900" />
                </div>
                <div className="space-y-0.5">
                  <div className="text-amber-900 font-extrabold uppercase text-[10px] tracking-wider flex items-center space-x-1.5">
                    <span>🔒 Chef Privilege Enforced (View Only Mode)</span>
                  </div>
                  <p className="text-amber-900 text-xs font-semibold">
                    Only <strong>Executive Chef Karim Zayani</strong> can put, add, or alter ingredients. You are viewing in read-only audit mode as <strong>{currentUser.name} ({currentUser.role.replace('_', ' ')})</strong>. Arun Kumar and other staff cannot alter Chef entries.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-[#F8FAF9] rounded-2xl border border-[#D5E5DE] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                    Field 1: Ingredient Name (Free Text)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Fresh Farm Chicken, Basmati Rice, Cooking Oil..."
                    value={newPartyIng}
                    onChange={(e) => setNewPartyIng(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold text-[#192A24] mb-1">
                    Field 2: Amount Used (Free Text: carton, kg, tins, pieces)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 1 carton, 6 kg, 2 tins, 25 pieces..."
                    value={newPartyAmount}
                    onChange={(e) => setNewPartyAmount(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 bg-white border border-[#D5E5DE] rounded-xl px-3 py-2 text-xs font-bold text-[#192A24] focus:outline-none focus:border-[#236B50]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleAddPartyRow}
                    className="w-full py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 bg-[#236B50] hover:bg-[#1C5740] active:scale-98 text-white rounded-xl text-xs font-extrabold shadow-sm transition-all cursor-pointer flex items-center justify-center space-x-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Add to Party Costing</span>
                  </button>
                </div>
              </div>
            )}

            {/* Current Party Ingredients Table */}
            <div className="overflow-x-auto rounded-2xl border border-[#D5E5DE]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAF9] text-[#5A6F66] font-bold text-[10px] uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Logged Ingredient</th>
                    <th className="py-2.5 px-3">Chef Amount Used</th>
                    <th className="py-2.5 px-3">Purchasing Cost (Arun)</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2ECE7]">
                  {partyChefEntries.map(entry => (
                    <tr key={entry.id} className="hover:bg-[#F6FAF8] transition-colors">
                      <td className="py-2.5 px-3 font-bold text-[#192A24]">
                        {entry.ingredient}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-extrabold text-emerald-800">
                        {entry.amountUsed}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-bold text-[#192A24]">
                        {entry.costAED.toFixed(2)} AED
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {isChefRole ? (
                          <button
                            type="button"
                            onClick={() => handleRemovePartyRow(entry.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            aria-label={`Remove ${entry.ingredient}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : (
                          <span className="text-slate-400 text-[11px]" title="Only Executive Chef can alter ingredients">🔒 Locked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-[#E2ECE7]">
              <div className="text-xs text-[#5A6F66] font-mono tabular-nums">
                Food Costing (Ingredients Only) for {partyGuests} guests: <strong className="text-[#192A24]">{formatCurrency(totalPartyIngredientsCost)}</strong>
              </div>
              <div className="text-[11px] font-semibold text-[#5A6F66] tabular-nums">
                {partyChefEntries.length} items logged &middot; Cost per guest: <strong className="text-[#236B50] font-mono">{formatCurrency(partyFoodCostPerGuest)}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          TAB 3: MASTER RECIPE CATALOGUE & BATCH SCALING
          ========================================================= */}
      {activeSubTab === 'recipes_catalogue' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2ECE7] rounded-3xl p-5 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#5A6F66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search recipe or dish name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[#F6FAF8] border border-[#D5E5DE] rounded-2xl pl-10 pr-3 py-2 text-xs text-[#192A24] placeholder-[#7D948A] focus:outline-none focus:border-[#236B50]"
              />
            </div>

            <div className="flex items-center space-x-3 w-full md:w-auto justify-between md:justify-end">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-[#F6FAF8] border border-[#D5E5DE] rounded-2xl px-3.5 py-2 text-xs text-[#192A24] font-medium focus:outline-none focus:border-[#236B50]"
              >
                <option value="all">All Food Courses</option>
                <option value="Soups & Starters">Soups & Starters</option>
                <option value="Salads & Cold Mezze">Salads & Cold Mezze</option>
                <option value="Main Courses">Main Courses</option>
                <option value="Rice, Breads & Accompaniments">Rice, Breads & Accompaniments</option>
                <option value="Desserts & Sweets">Desserts & Sweets</option>
                <option value="Welcome Drinks">Welcome Drinks</option>
              </select>
            </div>
          </div>

          {/* Recipe Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredRecipes.map((recipe) => {
              const metrics = computeRecipeDirectCost(recipe, ingredientsMap);
              const isProfitHealthy = metrics.foodCostPercent <= 35;

              return (
                <div
                  key={recipe.id}
                  className="bg-white border border-[#E2ECE7] hover:border-[#236B50]/40 rounded-3xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF3EF] text-[#236B50]">
                        {recipe.category}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isProfitHealthy ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {formatPercent(metrics.foodCostPercent)} Food Cost
                      </span>
                    </div>

                    <h3 className="font-extrabold text-[#192A24] text-base mb-1">
                      {recipe.name}
                    </h3>
                    <p className="text-xs text-[#5A6F66] line-clamp-2 mb-4 leading-relaxed">
                      {recipe.description}
                    </p>

                    <div className="grid grid-cols-3 gap-2 p-3 bg-[#F8FAF9] rounded-2xl border border-[#E2ECE7] text-center mb-4">
                      <div>
                        <div className="text-[10px] text-[#5A6F66]">Raw Food</div>
                        <div className="text-xs font-black text-[#192A24] mt-0.5 font-mono">
                          {formatCurrency(metrics.ingredientCostTotal)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#5A6F66]">Total Cost</div>
                        <div className="text-xs font-black text-[#236B50] mt-0.5 font-mono">
                          {formatCurrency(metrics.totalCostPerPortion)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#5A6F66]">Gross Profit</div>
                        <div className="text-xs font-black text-[#236B50] mt-0.5 font-mono">
                          +{formatCurrency(metrics.grossProfitPerPortion)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E2ECE7] flex items-center justify-between">
                    <div className="text-xs">
                      <span className="text-[#5A6F66]">Portion Price: </span>
                      <span className="font-extrabold text-[#192A24]">{formatCurrency(recipe.suggestedSellingPrice)}</span>
                    </div>
                    <button
                      onClick={() => setSelectedRecipeForDetails(recipe)}
                      className="px-3 py-1.5 rounded-full bg-[#EBF3EF] hover:bg-[#DEEBE5] text-[#236B50] text-xs font-bold transition-colors cursor-pointer"
                    >
                      View Recipe
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}



      {/* Recipe Detail Drawer */}
      {selectedRecipeForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-[#D5E5DE] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2ECE7]">
              <div>
                <h3 className="font-extrabold text-base text-[#192A24]">{selectedRecipeForDetails.name}</h3>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF3EF] text-[#236B50]">
                  {selectedRecipeForDetails.category}
                </span>
              </div>
              <button
                onClick={() => setSelectedRecipeForDetails(null)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-[#5A6F66]">{selectedRecipeForDetails.description}</p>
              
              <div className="overflow-x-auto rounded-2xl border border-[#D5E5DE]">
                <table className="w-full text-left">
                  <thead className="bg-[#F8FAF9] text-[#5A6F66] font-bold text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">Ingredient</th>
                      <th className="py-2 px-3">Portion Qty</th>
                      <th className="py-2 px-3">Cost AED</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2ECE7]">
                    {selectedRecipeForDetails.ingredients.map((ing, i) => (
                      <tr key={i}>
                        <td className="py-2 px-3 font-semibold text-[#192A24]">{ing.ingredientName}</td>
                        <td className="py-2 px-3 font-mono">{ing.quantityPerPortion} {ing.unit}</td>
                        <td className="py-2 px-3 font-mono font-bold text-[#192A24]">{ing.calculatedCost.toFixed(2)} AED</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-3 bg-[#EBF5F0] rounded-2xl border border-[#B8DFC9] flex justify-between font-bold text-xs text-[#236B50]">
                <span>Total Dish Cost: {formatCurrency(selectedRecipeForDetails.totalCostPerPortion)}</span>
                <span>Selling Price: {formatCurrency(selectedRecipeForDetails.suggestedSellingPrice)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          CALCULATOR 4: GENERAL LEDGER POSTING REPORTS DIRECTORY
          ========================================================= */}
      {activeSubTab === 'posting_reports' && (
        <div className="space-y-6">
          {/* Top Banner */}
          <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-white rounded-3xl p-5 border border-purple-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-black uppercase tracking-wider bg-purple-700 text-white px-2.5 py-0.5 rounded-full">
                  Accounting & GL Audit Journal
                </span>
                <span className="text-sm font-extrabold text-purple-950">
                  Official Food Costing Posting Reports & Dual Attestation Stamps
                </span>
              </div>
              <p className="text-xs text-purple-900 max-w-2xl">
                Certified records containing <strong>Executive Chef Karim's Official Stamped Ingredient Usages</strong> and <strong>Arun Kumar's Purchasing General Ledger Journal Entries</strong>. All figures are permanently audited and available to print or export.
              </p>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <span className="px-3.5 py-1.5 rounded-full bg-purple-100 text-purple-900 text-xs font-black border border-purple-300">
                {costedPostingParties.length} Posted Reports Certified
              </span>
            </div>
          </div>

          {/* Posting Reports Grid / List */}
          {costedPostingParties.length === 0 ? (
            <div className="bg-white border border-[#E2ECE7] rounded-3xl p-12 text-center text-[#5A6F66] space-y-3">
              <FileText className="w-10 h-10 text-purple-400 mx-auto" />
              <h3 className="text-base font-extrabold text-[#192A24]">No Costing Reports Posted Yet</h3>
              <p className="text-xs max-w-md mx-auto">
                Once Chef Karim logs and stamps ingredients for concluded parties and Arun Kumar enters purchasing rates, the official Posting Reports will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {costedPostingParties.map(party => {
                const entries = party.chefPartyEntries || [];
                const isFoodParty = Boolean(party.hasFoodFromHotel);
                const rawIngredientsCost = isFoodParty
                  ? entries.reduce((s, e) => s + (e.calculatedCostAED || 0), 0)
                  : 0;
                const guests = party.guestCount || 30;
                const totalDirectFoodCost = isFoodParty
                  ? (entries.length > 0 ? rawIngredientsCost : (party.foodCostActualTotal || 0))
                  : 0;
                const hallRate = party.hallCostPerHour && party.hallCostPerHour > 0 ? party.hallCostPerHour : HALL_FIXED_COST_PER_HOUR;
                const hallFixedCost = calculateHallFixedCost(party.bookingHours, party.hallDirectCost, hallRate);
                const additionalCost = (party.beverageCostTotal || 0) + (party.decorAndAVCost || 0) + (party.staffingCost || 0);
                const totalHallOnlyDirectCost = hallFixedCost + additionalCost;
                const billedFoodRevenue = isFoodParty ? (party.foodPricePerGuestCharged || 60) * guests : 0;
                const paySummary = getBookingPaymentSummary(party);
                const foodCostPercent = billedFoodRevenue > 0 ? (totalDirectFoodCost / billedFoodRevenue) * 100 : 0;

                const postingReportNum = party.postingReportNumber || `CPH-GL-POST-${party.bookingNumber.replace(/[^0-9]/g, '') || '2026-001'}`;
                const chefStampNum = party.chefStampSerial || `CPH-CHEF-STAMP-${party.bookingNumber.replace(/[^0-9]/g, '') || '2026-001'}`;
                const postingDate = party.glPostingDate || party.arunCostedAt || new Date().toISOString();
                const chefLogDate = party.chefApprovedAt || party.chefForwardedAt || party.eventDate;

                return (
                  <div 
                    key={party.id}
                    className="bg-white rounded-3xl p-6 border border-purple-200 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-black text-purple-900">
                          {postingReportNum}
                        </span>
                        <span className="font-bold text-emerald-800 flex items-center space-x-1">
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>{isFoodParty ? 'GL Posted & Stamped' : 'Hall-Only GL Posted'}</span>
                        </span>
                      </div>

                      <h3 className="text-base font-extrabold text-[#192A24]">
                        {party.clientName}
                      </h3>
                      <div className="text-xs text-[#5A6F66]">
                        {party.eventType} &middot; <strong className="text-[#192A24]">{party.guestCount} Guests</strong> ({party.hallName})
                      </div>

                      {/* Attestation Details */}
                      <div className="grid grid-cols-2 gap-2 p-3 bg-purple-50/50 rounded-2xl border border-purple-100 text-[11px]">
                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">
                            {isFoodParty ? '1. Chef Stamp:' : '1. Food Costing:'}
                          </span>
                          <strong className="text-amber-900 font-mono text-[10px] block truncate">
                            {isFoodParty ? chefStampNum : 'Hall Only (Bypasses Chef)'}
                          </strong>
                          <span className="text-[10px] text-slate-500">
                            {isFoodParty ? `Logged: ${new Date(chefLogDate).toLocaleDateString('en-GB')}` : `Event: ${party.eventDate}`}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px] uppercase font-bold">2. Accounts Post:</span>
                          <strong className="text-purple-900 font-mono text-[10px] block truncate">{party.arunCostedBy || 'Arun Kumar'}</strong>
                          <span className="text-[10px] text-slate-500">Posted: {new Date(postingDate).toLocaleDateString('en-GB')}</span>
                        </div>
                      </div>

                      {/* Financial Metrics */}
                      {isFoodParty ? (
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Billed Food Rev</span>
                            <strong className="text-xs text-slate-900 font-mono tabular-nums">{formatCurrency(billedFoodRevenue)}</strong>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Food Cost</span>
                            <strong className="text-xs text-rose-700 font-mono tabular-nums">{formatCurrency(totalDirectFoodCost)}</strong>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Food Cost %</span>
                            <strong className={`text-xs font-mono font-bold tabular-nums ${foodCostPercent <= 40 ? 'text-emerald-700' : 'text-amber-700'}`}>
                              {foodCostPercent.toFixed(1)}%
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Hall Revenue</span>
                            <strong className="text-xs text-slate-900 font-mono tabular-nums">{formatCurrency(paySummary.totalBill)}</strong>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Hall Fixed</span>
                            <strong className="text-xs text-[#236B50] font-mono tabular-nums">{formatCurrency(hallFixedCost)}</strong>
                          </div>
                          <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                            <span className="text-[9px] uppercase text-slate-500 block font-bold">Fixed + Extras</span>
                            <strong className="text-xs text-rose-700 font-mono tabular-nums">{formatCurrency(totalHallOnlyDirectCost)}</strong>
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedPostingReportBooking(party)}
                      className="w-full py-3 sm:py-2.5 min-h-[44px] bg-[#236B50] hover:bg-[#1C5740] active:scale-98 text-white text-xs font-black rounded-2xl shadow-sm transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>📄 View / Download A4 Posting Report</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Official General Ledger Posting Report Modal */}
      {selectedPostingReportBooking && (
        <PostingReportModal
          booking={selectedPostingReportBooking}
          currentUser={currentUser}
          onClose={() => setSelectedPostingReportBooking(null)}
        />
      )}

      {/* Standalone Chef & Accounts Costing Workflow Modal */}
      {costingModalBooking && (
        <ChefAccountsCostingWorkflow
          booking={costingModalBooking}
          currentUser={currentUser}
          allUsers={allUsers}
          recipes={recipes}
          ingredients={ingredients}
          onClose={() => setCostingModalBooking(null)}
          onSaveCosting={(bookingId, entries, method, status, actualCost, cNotes, aNotes) => {
            if (onSavePartyCosting) {
              onSavePartyCosting(bookingId, entries, method, status, actualCost, cNotes, aNotes);
            }
            if (status === 'costed_by_arun' || status === 'approved') {
              const nowIso = new Date().toISOString();
              setSelectedPostingReportBooking({
                ...costingModalBooking,
                chefPartyEntries: entries,
                costingMethod: method,
                costingStatus: status,
                foodCostActualTotal: actualCost,
                chefNotes: cNotes,
                arunAccountsNotes: aNotes,
                arunCostedAt: nowIso,
                arunCostedBy: currentUser.name,
                postingReportGenerated: true,
                postingReportNumber: costingModalBooking.postingReportNumber || `CPH-GL-POST-${costingModalBooking.bookingNumber.replace(/[^0-9]/g, '') || Date.now()}`,
                glPostingDate: costingModalBooking.glPostingDate || nowIso,
              });
            }
            setCostingModalBooking(null);
            setToastMessage({
              type: 'success',
              text: status === 'forwarded_to_accounts'
                ? '✓ Chef ingredient quantities logged and forwarded to Accounts FIFO queue!'
                : '✓ Accounts costing finalized & locked. GL journal entry created!',
            });
          }}
          onSaveHallOnlyCosting={(bookingId, payload) => {
            if (onSaveHallOnlyCosting) {
              onSaveHallOnlyCosting(bookingId, payload);
            }
            const nowIso = new Date().toISOString();
            setSelectedPostingReportBooking({
              ...costingModalBooking,
              bookingHours: payload.bookingHours,
              hallCostPerHour: payload.hallCostPerHour,
              hallDirectCost: payload.hallDirectCost,
              beverageCostTotal: payload.beverageCostTotal,
              decorAndAVCost: payload.decorAndAVCost,
              staffingCost: payload.staffingCost,
              foodCostActualTotal: 0,
              costingStatus: 'costed_by_arun',
              arunAccountsNotes: payload.arunNotes,
              arunCostedAt: nowIso,
              arunCostedBy: currentUser.name,
              postingReportGenerated: true,
              postingReportNumber: costingModalBooking.postingReportNumber || `CPH-GL-POST-${costingModalBooking.bookingNumber.replace(/[^0-9]/g, '') || Date.now()}`,
              glPostingDate: costingModalBooking.glPostingDate || nowIso,
            });
            setCostingModalBooking(null);
            setToastMessage({
              type: 'success',
              text: '✓ Hall-Only fixed & additional costing finalized & posted to GL!',
            });
          }}
          onOpenA4Sheet={onOpenA4Sheet}
        />
      )}
    </div>
  );
};
