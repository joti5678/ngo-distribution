'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Icons } from '../../components/Icons';

export default function ProductGroupsPage() {
  const [groups, setGroups] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [msg, setMsg] = useState({ text: '', type: '' });

  // Creation Form States
  const [groupName, setGroupName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [description, setDescription] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Edit Modal States
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<any>(null);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Confirmation Modal
  const [groupToDelete, setGroupToDelete] = useState<any>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // 2-Column Builder States
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [loadingBag, setLoadingBag] = useState(false);
  const [activeGroup, setActiveGroup] = useState<any>(null);
  const [bagItems, setBagItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');

  // Details Modal States
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const callApi = async (action: string, payload?: any) => {
    const res = await fetch('/api/catalog/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed.');
    return data;
  };

  const fetchInitialData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/catalog/groups', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load packages.');

      setGroups(data.groups || []);
      setProducts(data.products || []);
    } catch (err: any) {
      showMessage(err?.message || 'Error loading product packages.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || !groupCode.trim()) return;

    setIsCreating(true);
    try {
      const res = await callApi('create_group', {
        group_name: groupName.trim(),
        group_code: groupCode.trim(),
        description: description.trim(),
      });
      if (res.group) {
        setGroups((prev) => [res.group, ...prev]);
      }
      setGroupName('');
      setGroupCode('');
      setDescription('');
      showMessage(res.message || 'Package created successfully!');
    } catch (err: any) {
      showMessage(err?.message || 'Failed to create package.', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (grp: any) => {
    setEditingGroup(grp);
    setEditName(grp.group_name || '');
    setEditCode(grp.group_code || '');
    setEditDesc(grp.description || '');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    setIsSavingEdit(true);
    try {
      const res = await callApi('update_group', {
        id: editingGroup.id,
        group_name: editName.trim(),
        group_code: editCode.trim(),
        description: editDesc.trim(),
      });
      setGroups((prev) =>
        prev.map((g) =>
          g.id === editingGroup.id
            ? {
                ...g,
                group_name: editName.trim(),
                group_code: editCode.trim(),
                description: editDesc.trim(),
              }
            : g
        )
      );
      showMessage(res.message || 'Package updated successfully!');
      setIsEditModalOpen(false);
    } catch (err: any) {
      showMessage(err?.message || 'Failed to update package.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!groupToDelete) return;
    setIsDeleting(true);
    try {
      await callApi('delete_group', { id: groupToDelete.id });
      setGroups((prev) => prev.filter((g) => g.id !== groupToDelete.id));
      setGroupToDelete(null);
      showMessage('Package deleted.');
    } catch (err: any) {
      showMessage(err?.message || 'Failed to delete package.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const loadBagItems = async (groupId: string) => {
    setLoadingBag(true);
    try {
      const res = await fetch(`/api/catalog/groups?groupId=${encodeURIComponent(groupId)}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load package items.');
      setBagItems(data.bag_items || []);
    } catch (err: any) {
      showMessage(err?.message || 'Failed to load package items.', 'error');
    } finally {
      setLoadingBag(false);
    }
  };

  const openBuilderModal = async (group: any) => {
    setActiveGroup(group);
    setProductSearch('');
    setBagItems([]);
    setIsBuilderOpen(true);
    await loadBagItems(group.id);
  };

  const handleAddToBag = async (product: any) => {
    if (!activeGroup) return;
    if (bagItems.some((item) => item.product_id === product.id)) {
      showMessage('Product is already in this package.', 'error');
      return;
    }
    try {
      const res = await callApi('add_item', {
        group_id: activeGroup.id,
        product_id: product.id,
      });
      const nextItems = res.bag_items || [];
      setBagItems(nextItems);
      setGroups((prev) =>
        prev.map((g) => (g.id === activeGroup.id ? { ...g, item_count: nextItems.length } : g))
      );
    } catch (err: any) {
      showMessage(err?.message || 'Error adding product.', 'error');
    }
  };

  const handleRemoveFromBag = async (db_id: string) => {
    if (!activeGroup) return;
    try {
      const res = await callApi('remove_item', {
        group_id: activeGroup.id,
        db_id,
      });
      const nextItems = res.bag_items || [];
      setBagItems(nextItems);
      setGroups((prev) =>
        prev.map((g) => (g.id === activeGroup.id ? { ...g, item_count: nextItems.length } : g))
      );
    } catch (err: any) {
      showMessage(err?.message || 'Error removing product.', 'error');
    }
  };

  const openDetailsModal = async (group: any) => {
    setActiveGroup(group);
    setBagItems([]);
    setIsDetailsOpen(true);
    await loadBagItems(group.id);
  };

  const filteredProducts = products.filter(
    (p) =>
      String(p.name || '').toLowerCase().includes(productSearch.toLowerCase()) ||
      String(p.code || '').toLowerCase().includes(productSearch.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-slate-50 w-full animate-in fade-in duration-500 relative">
      {/* Header */}
      <header className="flex h-20 bg-white border-b border-slate-200 items-center px-4 md:px-6 shrink-0 shadow-xs z-20 justify-between">
        <div className="flex items-center min-w-0">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="mr-3 md:mr-4 p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors shrink-0"
            title="Go Back"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 19l-7-7m0 0l7-7m-7 7h18"
              />
            </svg>
          </button>
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-black text-slate-900 truncate">
              Product Packages &amp; Kits
            </h2>
            <p className="text-xs text-slate-500 font-semibold hidden md:block truncate">
              Create standard kits (e.g., CRI, Winter Kit) for one-click manifest assignment
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchInitialData}
          disabled={isLoading}
          className="text-xs font-bold px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition disabled:opacity-50 shrink-0"
        >
          {isLoading ? 'Refreshing...' : '↻ Refresh'}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6 grid grid-cols-1 xl:grid-cols-3 gap-6 relative custom-scrollbar">
        {/* Toast Notification */}
        {msg.text && (
          <div
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-[120] p-4 rounded-xl shadow-lg border text-sm font-bold animate-in slide-in-from-top-2 flex items-center ${
              msg.type === 'error'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            <span className="mr-2 text-lg">{msg.type === 'error' ? '⚠️' : '✅'}</span> {msg.text}
          </div>
        )}

        {/* Create Form (Left Column) */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm xl:col-span-1 h-fit">
          <h3 className="text-base font-black text-slate-900 mb-5 flex items-center">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center mr-3">
              <Icons.Plus />
            </div>
            Create New Package
          </h3>
          <form onSubmit={handleCreateGroup} className="space-y-4">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                Package Name *
              </label>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500 focus:bg-white transition-colors"
                placeholder="e.g. Standard CRI Kit"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                Package Code *
              </label>
              <input
                type="text"
                value={groupCode}
                onChange={(e) => setGroupCode(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 font-bold font-mono outline-none focus:border-indigo-500 focus:bg-white transition-colors"
                placeholder="e.g. PKG-CRI-01"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                Description (Optional)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 font-medium outline-none focus:border-indigo-500 focus:bg-white transition-colors resize-none"
                placeholder="What does this package contain?"
              />
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full text-white bg-gradient-to-r from-indigo-600 to-cyan-600 py-3 rounded-xl text-sm font-black shadow-md hover:shadow-lg transition-all mt-2 disabled:opacity-50"
            >
              {isCreating ? 'Saving...' : 'Save Package'}
            </button>
          </form>
        </div>

        {/* Groups List (Right Column) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm xl:col-span-2 overflow-hidden flex flex-col h-fit">
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className="p-4 text-[11px] font-black text-slate-600 uppercase">
                    Package Name &amp; Code
                  </th>
                  <th className="p-4 text-[11px] font-black text-slate-600 uppercase">
                    Description
                  </th>
                  <th className="p-4 text-[11px] font-black text-slate-600 uppercase text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={3} className="p-10 text-center">
                      <Icons.Spinner />
                    </td>
                  </tr>
                ) : groups.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-10 text-center text-sm text-slate-500 font-semibold">
                      No packages created yet.
                    </td>
                  </tr>
                ) : (
                  groups.map((grp) => (
                    <tr key={grp.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-extrabold text-slate-900 text-sm">{grp.group_name}</p>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {grp.item_count || 0} item{grp.item_count === 1 ? '' : 's'}
                          </span>
                        </div>
                        <p className="text-xs text-indigo-600 font-mono font-bold mt-0.5">
                          {grp.group_code}
                        </p>
                      </td>
                      <td className="p-4">
                        <p className="text-xs text-slate-600 font-medium">
                          {grp.description || 'No description'}
                        </p>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex justify-end items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailsModal(grp)}
                            className="px-3 py-1.5 bg-emerald-50 text-emerald-700 text-[11px] font-extrabold rounded-lg hover:bg-emerald-100 transition-colors border border-emerald-200"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => openBuilderModal(grp)}
                            className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-[11px] font-extrabold rounded-lg border border-indigo-200 hover:bg-indigo-100 transition-colors"
                          >
                            Manage Items
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(grp)}
                            className="p-2 text-amber-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Edit Package"
                          >
                            <Icons.Edit />
                          </button>
                          <button
                            type="button"
                            onClick={() => setGroupToDelete(grp)}
                            className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Package"
                          >
                            <Icons.Trash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* EDIT MODAL */}
      {isEditModalOpen && editingGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setIsEditModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-lg text-slate-900">Edit Package</h3>
                <p className="text-xs text-indigo-600 font-mono mt-0.5 font-bold">
                  {editingGroup.group_code}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 bg-white border border-slate-200 text-slate-500 rounded-lg hover:bg-slate-100"
              >
                <Icons.Close />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Package Name *
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Package Code *
                </label>
                <input
                  type="text"
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold font-mono outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  rows={3}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-medium outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingEdit}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3 rounded-xl text-sm transition-all shadow-md flex justify-center items-center disabled:opacity-50"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {groupToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isDeleting && setGroupToDelete(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 text-center animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl">
              ⚠️
            </div>
            <h4 className="font-black text-lg text-slate-900 mb-2">Delete Package?</h4>
            <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed">
              Permanently delete <strong>{groupToDelete.group_name}</strong> ({groupToDelete.group_code})
              and unlink all products inside it?
            </p>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmDeleteGroup}
              className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-3 rounded-xl mb-2.5 text-sm shadow-md disabled:opacity-50"
            >
              {isDeleting ? 'Deleting...' : 'Yes, Delete Package'}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setGroupToDelete(null)}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 2-COLUMN BUILDER MODAL */}
      {isBuilderOpen && activeGroup && (
        <div
          className="fixed inset-0 z-[100] flex flex-col bg-slate-900/70 backdrop-blur-sm p-2 md:p-6"
          onClick={() => setIsBuilderOpen(false)}
        >
          <div
            className="bg-white w-full max-w-5xl mx-auto rounded-2xl shadow-2xl border border-slate-200 flex flex-col flex-1 overflow-hidden h-full animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 md:p-4 border-b border-slate-200 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-3">
                <div className="bg-white/20 p-2 rounded-lg">
                  <Icons.Catalog />
                </div>
                <div>
                  <h3 className="font-black text-sm md:text-lg">Package Items Builder</h3>
                  <p className="text-[11px] text-indigo-300">
                    Editing items for:{' '}
                    <span className="font-bold text-white">{activeGroup.group_name}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="text-white bg-slate-800 p-1.5 rounded-lg hover:bg-slate-700 transition-colors"
              >
                <Icons.Close />
              </button>
            </div>

            <div className="flex-1 flex flex-col md:flex-row bg-slate-100 overflow-hidden">
              {/* Left Column: Available Products */}
              <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-white md:h-full h-1/2">
                <div className="p-4 border-b border-slate-100 bg-slate-50 shrink-0">
                  <h4 className="font-black text-slate-800 text-xs uppercase mb-2.5">
                    Available Products ({filteredProducts.length})
                  </h4>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Icons.Search />
                    </div>
                    <input
                      type="text"
                      placeholder="Search products by name or code..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                  {filteredProducts.length === 0 ? (
                    <div className="text-center text-xs font-bold text-slate-400 p-8">
                      No active products found matching your search.
                    </div>
                  ) : (
                    filteredProducts.map((product) => {
                      const alreadyAdded = bagItems.some((b) => b.product_id === product.id);
                      return (
                        <div
                          key={product.id}
                          className={`flex items-center justify-between p-3 border rounded-xl transition-colors ${
                            alreadyAdded
                              ? 'border-indigo-200 bg-indigo-50/40'
                              : 'border-slate-200 bg-slate-50 hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 truncate pr-2">
                            <span
                              className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                product.product_type === 'LPG'
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {product.product_type}
                            </span>
                            <div className="truncate">
                              <p className="font-extrabold text-slate-900 text-xs truncate flex items-center gap-1.5">
                                {product.name}
                                {product.is_open_stock && (
                                  <span className="px-1.5 py-0.5 text-[8px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black">
                                    Open
                                  </span>
                                )}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {product.code} | Unit: {product.unit_type}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => handleAddToBag(product)}
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors shadow-2xs ${
                              alreadyAdded
                                ? 'bg-indigo-600 text-white border-indigo-600 cursor-default'
                                : 'bg-white border-slate-200 text-indigo-600 hover:border-indigo-500 hover:bg-indigo-50'
                            }`}
                            title={alreadyAdded ? 'Already in package' : 'Add to package'}
                          >
                            {alreadyAdded ? (
                              <span className="text-xs font-black">✓</span>
                            ) : (
                              <Icons.Plus />
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Package Bag */}
              <div className="w-full md:w-1/2 flex flex-col bg-slate-50 md:h-full h-1/2">
                <div className="p-4 border-b border-indigo-100 bg-indigo-50/80 flex justify-between items-center shrink-0">
                  <h4 className="font-black text-indigo-900 text-xs uppercase flex items-center">
                    <span className="mr-2 text-base">📥</span> Package Bag
                  </h4>
                  <span className="bg-indigo-600 text-white text-[10px] font-black px-3 py-1 rounded-full shadow-2xs">
                    {bagItems.length} Added
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 relative custom-scrollbar">
                  {loadingBag ? (
                    <div className="p-8 text-center">
                      <Icons.Spinner />
                    </div>
                  ) : bagItems.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center p-4">
                      <span className="text-4xl mb-2 opacity-50">📦</span>
                      <p className="text-sm font-bold text-slate-500">Bag is empty</p>
                      <p className="text-[11px] mt-1">Add products from the left panel</p>
                    </div>
                  ) : (
                    bagItems.map((item) => (
                      <div
                        key={item.db_id}
                        className="bg-white p-3.5 rounded-xl border border-indigo-100 shadow-2xs relative flex items-center justify-between transition-colors hover:border-indigo-300"
                      >
                        <div className="pr-8 min-w-0">
                          <div className="flex items-center space-x-2 mb-1">
                            <span
                              className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase ${
                                item.product_type === 'LPG'
                                  ? 'bg-orange-50 text-orange-600'
                                  : 'bg-emerald-50 text-emerald-600'
                              }`}
                            >
                              {item.product_type}
                            </span>
                            <span className="text-[9.5px] font-bold text-slate-400 font-mono uppercase">
                              {item.unit_type}
                            </span>
                            {item.is_open_stock && (
                              <span className="px-1.5 py-0.5 text-[8px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black uppercase">
                                Open Stock
                              </span>
                            )}
                          </div>
                          <p className="font-extrabold text-slate-900 text-sm leading-tight truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                            Code: {item.code}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFromBag(item.db_id)}
                          className="text-rose-500 hover:text-rose-700 bg-rose-50 p-2 rounded-xl border border-transparent hover:border-rose-200 transition-colors shrink-0"
                          title="Remove"
                        >
                          <Icons.Trash />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-4 bg-white border-t border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsBuilderOpen(false)}
                    className="w-full bg-slate-900 hover:bg-black text-white font-black py-3 rounded-xl text-sm transition-all shadow-md"
                  >
                    ✓ Done &amp; Close Builder
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETAILS VIEW MODAL */}
      {isDetailsOpen && activeGroup && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm px-4"
          onClick={() => setIsDetailsOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50 shrink-0">
              <div>
                <h3 className="font-black text-slate-900 text-lg">Package Details</h3>
                <p className="text-xs text-indigo-600 font-bold mt-0.5">{activeGroup.group_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                className="text-slate-400 hover:text-slate-700 bg-white p-1.5 rounded-lg border border-slate-200"
              >
                <Icons.Close />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto custom-scrollbar">
              <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-3">
                Products Included ({bagItems.length})
              </h4>
              {loadingBag ? (
                <div className="py-8 text-center">
                  <Icons.Spinner />
                </div>
              ) : bagItems.length === 0 ? (
                <p className="text-xs font-semibold text-slate-500 text-center p-4 bg-slate-50 rounded-xl border border-slate-100">
                  No products added to this package yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {bagItems.map((item) => (
                    <li
                      key={item.db_id}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <div className="flex items-center space-x-3 min-w-0 pr-2">
                        <span
                          className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                            item.product_type === 'LPG'
                              ? 'bg-orange-100 text-orange-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {item.product_type}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono mt-0.5">{item.code}</p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase shrink-0">
                        {item.unit_type}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}