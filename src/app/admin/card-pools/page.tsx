'use client';

import { useState, useCallback, useEffect, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useCollection, useFirestore, useMemoFirebase, useStorage } from '@/firebase';
import { collection, doc, getDoc, setDoc, deleteDoc, updateDoc, query, orderBy } from '@/lib/audited-firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { compressImageToWebP } from '@/lib/image-compress';
import { v4 as uuidv4 } from 'uuid';
import { Card } from "@/components/ui/card";
import { Button } from '@/components/ui/button';
import { PlusCircle, Edit, Trash2, Loader2, List, Image as ImageIcon, Save } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { SafeImage } from '@/components/safe-image';
import { AIImageGeneratorDialog } from '@/components/admin/ai-image-generator-dialog';

interface DrawCategory {
    id?: string;
    name: string;
    imageUrl: string;
    order?: number;
    isActive?: boolean;
}

interface CardPool {
    id: string;
    categoryId?: string;
}

interface CategoryWithData extends DrawCategory {
    poolCount: number;
}

export default function DrawCategoriesAdminPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const storage = useStorage();
    const { toast } = useToast();

    // Dialog states
    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [isEditDialogOpen, setIsEditDetailsOpen] = useState(false);
    
    // Form states
    const [categoryName, setCategoryName] = useState('');
    const [editingCategory, setEditingCategory] = useState<DrawCategory | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    // Image upload states
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);

    const [categoriesWithData, setCategoriesWithData] = useState<CategoryWithData[]>([]);

    const categoriesCollectionRef = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'drawCategories'), orderBy('order', 'asc'));
    }, [firestore]);

    const { data: categories, isLoading: isLoadingCategories } = useCollection<DrawCategory>(categoriesCollectionRef);
    const { data: cardPools, isLoading: isLoadingPools } = useCollection<CardPool>(useMemoFirebase(() => firestore ? collection(firestore, 'cardPools') : null, [firestore]));

     useEffect(() => {
        if (categories && cardPools) {
            const data = categories.map(cat => {
                const count = cardPools.filter(pool => pool.categoryId === cat.id).length;
                return { ...cat, poolCount: count };
            });
            setCategoriesWithData(data);
        }
    }, [categories, cardPools]);

    const resetForm = () => {
        setCategoryName('');
        setEditingCategory(null);
        setIsProcessing(false);
        setSelectedFile(null);
        setPreviewUrl(null);
        setUploadProgress(null);
    };

    const handleOpenAddDialog = () => {
        resetForm();
        setIsAddDialogOpen(true);
    };

    const handleOpenEditDialog = (category: DrawCategory) => {
        resetForm();
        setEditingCategory(category);
        setCategoryName(category.name);
        setPreviewUrl(category.imageUrl || null);
        setIsEditDetailsOpen(true);
    };

    const handleDialogClose = (open: boolean) => {
        if (!open && !isProcessing) {
            setIsAddDialogOpen(false);
            setIsEditDetailsOpen(false);
            resetForm();
        }
    };

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setSelectedFile(file);
            setPreviewUrl(URL.createObjectURL(file));
        }
    };

    const handleSaveCategory = async (mode: 'add' | 'edit') => {
        if (!categoryName.trim() || !firestore) {
            toast({ variant: 'destructive', title: '錯誤', description: '分類名稱不能為空。' });
            return;
        }

        setIsProcessing(true);
        
        try {
            let imageUrl = (previewUrl && !previewUrl.startsWith('blob:'))
                ? previewUrl
                : (editingCategory?.imageUrl || '');

            if (selectedFile && storage) {
                const fileExtension = selectedFile.name.split('.').pop();
                const fileName = `P-Carder/categories/${uuidv4()}.${fileExtension}`;
                const storageRef = ref(storage, fileName);
                const optimizedFile = await compressImageToWebP(selectedFile);
        const uploadTask = uploadBytesResumable(storageRef, optimizedFile);

                imageUrl = await new Promise((resolve, reject) => {
                    uploadTask.on('state_changed', 
                        (snapshot) => setUploadProgress((snapshot.bytesTransferred / snapshot.totalBytes) * 100),
                        reject,
                        () => getDownloadURL(uploadTask.snapshot.ref).then(resolve)
                    );
                });
            }

            if (mode === 'add') {
                const categoryId = categoryName.trim().toLowerCase().replace(/[\/\s]+/g, '-').replace(/^-+|-+$/g, '');
                if (!categoryId) {
                    toast({ variant: 'destructive', title: '名稱無效', description: '請輸入有效的分類名稱。' });
                    return;
                }
                const categoryDocRef = doc(firestore, 'drawCategories', categoryId);
                const existingDoc = await getDoc(categoryDocRef);
                if (existingDoc.exists()) {
                    toast({ variant: 'destructive', title: '分類已存在', description: `代碼「${categoryId}」已存在，請使用其他名稱。` });
                    return;
                }
                await setDoc(categoryDocRef, {
                    id: categoryId,
                    name: categoryName.trim(),
                    imageUrl: imageUrl || '',
                    order: (categories?.length ?? 0) + 1,
                    isActive: true,
                });
                toast({ title: '成功', description: `已新增分類：${categoryName}` });
                setIsAddDialogOpen(false);
            } else if (mode === 'edit' && editingCategory?.id) {
                const categoryDocRef = doc(firestore, 'drawCategories', editingCategory.id);
                await updateDoc(categoryDocRef, {
                    name: categoryName,
                    imageUrl: imageUrl,
                });
                toast({ title: '成功', description: `分類「${categoryName}」已更新。` });
                setIsEditDetailsOpen(false);
            }

            resetForm();
        } catch (error: any) {
            console.error("Error saving category:", error);
            toast({ variant: 'destructive', title: '錯誤', description: `儲存失敗: ${error.message}` });
        } finally {
            setIsProcessing(false);
        }
    };
    
    const handleDeleteCategory = async (category: DrawCategory) => {
      if (!firestore || !category.id) return;
      try {
        await deleteDoc(doc(firestore, 'drawCategories', category.id));
        toast({ title: '成功', description: `分類「${category.name}」已刪除。`});
      } catch (error) {
        console.error("Error deleting category:", error);
        toast({ variant: 'destructive', title: '錯誤', description: '刪除失敗。' });
      }
    }
    
    const handleToggleActive = async (categoryId: string, isActive: boolean) => {
        if (!firestore) return;
        try {
            await updateDoc(doc(firestore, 'drawCategories', categoryId), { isActive });
            toast({ title: '成功', description: '狀態已更新。' });
        } catch (error) {
            console.error("Error updating category status:", error);
            toast({ variant: 'destructive', title: '錯誤', description: '更新狀態失敗。' });
        }
    }
    
    const handleOrderChange = useCallback(async (categoryId: string, newOrder: number) => {
        if (!firestore || !categoryId) return;
        if (isNaN(newOrder)) return;
        try {
            const categoryRef = doc(firestore, 'drawCategories', categoryId);
            await updateDoc(categoryRef, { order: newOrder });
            toast({ title: '成功', description: '順序已更新。' });
        } catch (error) {
            console.error("Error updating category order:", error);
            toast({ variant: 'destructive', title: '錯誤', description: '更新順序失敗。' });
        }
    }, [firestore, toast]);
    
    const isLoading = isLoadingCategories || isLoadingPools;

    return (
        <div className="space-y-6 text-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">一番賞卡池管理</h1>
                    <p className="mt-1 text-xs text-slate-500">依球種／主題分類管理 GodPack 一番賞卡池，點擊「管理卡池」進入編輯配率與卡片。</p>
                </div>
                <Button onClick={handleOpenAddDialog} size="sm" className="font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-9 px-4 text-xs cursor-pointer">
                    <PlusCircle className="mr-1.5 h-3.5 w-3.5 text-amber-400" /> 新增分類
                </Button>
            </div>
            
            {/* 合併新增與編輯分類為單一彈窗，減少重複 JSX */}
            <Dialog open={isAddDialogOpen || isEditDialogOpen} onOpenChange={handleDialogClose}>
                <DialogContent className="sm:max-w-md bg-white border-none shadow-2xl rounded-2xl p-8">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-black text-slate-900">
                            {isEditDialogOpen ? '編輯分類詳情' : '新增一番賞分類'}
                        </DialogTitle>
                        {!isEditDialogOpen && (
                            <DialogDescription className="font-medium text-slate-500">
                                輸入分類名稱（如籃球、足球、棒球）並可選填封面圖片。
                            </DialogDescription>
                        )}
                    </DialogHeader>
                    <div className="py-4 space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="category-name" className="text-xs font-bold text-slate-500 uppercase tracking-widest">分類名稱</Label>
                            <Input
                                id="category-name"
                                value={categoryName}
                                onChange={e => setCategoryName(e.target.value)}
                                placeholder={isEditDialogOpen ? '' : '例如：年度精選'}
                                disabled={isProcessing}
                                className="h-12 border-slate-200 rounded-xl font-bold"
                            />
                        </div>
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">封面圖片</Label>
                                <AIImageGeneratorDialog
                                    initialTitle={categoryName || ''}
                                    initialCategory={categoryName || '卡池分類'}
                                    defaultType="category"
                                    defaultAspectRatio="3:4"
                                    onImageGenerated={(url) => {
                                        setPreviewUrl(url);
                                        setSelectedFile(null);
                                    }}
                                />
                            </div>
                            <div className="flex flex-col gap-4">
                                <div className="aspect-[3/4] relative w-32 mx-auto bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 overflow-hidden flex items-center justify-center group">
                                    {previewUrl ? (
                                        <SafeImage src={previewUrl} alt="preview" fill className="object-cover group-hover:scale-110 transition-transform duration-500" />
                                    ) : (
                                        <ImageIcon className="w-8 h-8 text-slate-200" />
                                    )}
                                </div>
                                <Input type="file" accept="image/*" onChange={handleFileChange} disabled={isProcessing} className="text-xs border-slate-200 h-10 file:font-bold" />
                                {uploadProgress !== null && (
                                    <div className="space-y-1">
                                        <Progress value={uploadProgress} className="h-1.5 bg-slate-100" />
                                        <p className="text-[10px] text-center font-black text-primary uppercase tracking-widest">{Math.round(uploadProgress)}% 上傳中</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => handleDialogClose(false)} disabled={isProcessing} className="font-bold">取消</Button>
                        <Button
                            onClick={() => handleSaveCategory(isEditDialogOpen ? 'edit' : 'add')}
                            disabled={isProcessing || !categoryName}
                            className="h-12 px-8 font-black bg-slate-900 text-white rounded-xl shadow-lg"
                        >
                            {isProcessing ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : isEditDialogOpen ? <Save className="mr-2 h-4 w-4" /> : null}
                            {isEditDialogOpen ? '儲存變更' : '確認建立'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Card className="border-slate-200 bg-white overflow-hidden shadow-sm rounded-2xl">
                <Table>
                    <TableHeader className="bg-slate-50">
                        <TableRow className="border-b-slate-200">
                            <TableHead className="w-20 text-center text-slate-900 font-black uppercase text-[10px] tracking-widest py-5">排序</TableHead>
                            <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest pl-6">分類名稱</TableHead>
                            <TableHead className="text-slate-900 font-black uppercase text-[10px] tracking-widest">卡池數量</TableHead>
                            <TableHead className="text-center text-slate-900 font-black uppercase text-[10px] tracking-widest">狀態</TableHead>
                            <TableHead className="text-right pr-8 text-slate-900 font-black uppercase text-[10px] tracking-widest">操作</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading && Array.from({ length: 5 }).map((_, i) => (
                            <TableRow key={i}>
                                <TableCell><Skeleton className="h-8 w-12 mx-auto" /></TableCell>
                                <TableCell className="pl-6"><Skeleton className="h-5 w-48" /></TableCell>
                                <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                                <TableCell><Skeleton className="h-6 w-12 mx-auto rounded-full" /></TableCell>
                                <TableCell className="text-right pr-8"><Skeleton className="h-9 w-24 ml-auto rounded-xl" /></TableCell>
                            </TableRow>
                        ))}
                        {categoriesWithData.map(category => (
                            <TableRow key={category.id} className="hover:bg-slate-50/50 transition-colors border-b-slate-100 group">
                                <TableCell>
                                    <Input
                                        type="number"
                                        defaultValue={category.order}
                                        className="h-9 w-16 text-center font-code font-black mx-auto bg-white border-slate-200 rounded-lg shadow-sm"
                                        onBlur={(e) => handleOrderChange(category.id!, parseInt(e.target.value))}
                                    />
                                </TableCell>
                                <TableCell className="pl-6 font-bold text-[15px] text-slate-900">
                                    <button 
                                        onClick={() => router.push(`/admin/card-pools/c/${category.id}`)}
                                        className="hover:text-amber-700 transition-colors flex items-center gap-2 cursor-pointer"
                                    >
                                        <List className="h-4 w-4 text-slate-400 group-hover:text-amber-600" />
                                        {category.name}
                                    </button>
                                </TableCell>
                                <TableCell>
                                    <Badge
                                        variant="secondary"
                                        className={category.poolCount > 0
                                            ? "bg-slate-900 text-white font-mono font-bold px-2.5 border-none h-6 tabular-nums"
                                            : "bg-slate-100 text-slate-500 font-mono font-semibold px-2.5 border-none h-6 tabular-nums"
                                        }
                                    >
                                        {category.poolCount} 個卡池
                                    </Badge>
                                </TableCell>
                                <TableCell className="text-center">
                                    <Switch checked={category.isActive !== false} onCheckedChange={(checked) => handleToggleActive(category.id!, checked)} />
                                </TableCell>
                                <TableCell className="text-right pr-6 space-x-1.5">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => router.push(`/admin/card-pools/c/${category.id}`)}
                                        className="rounded-lg font-semibold text-xs h-8 px-3 border-slate-200 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors cursor-pointer"
                                    >
                                        管理卡池 →
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-8 w-8 rounded-lg hover:bg-slate-100 cursor-pointer" onClick={() => handleOpenEditDialog(category)} title="編輯分類">
                                        <Edit className="h-4 w-4 text-slate-600" />
                                    </Button>
                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            <Button size="sm" variant="ghost" className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer" title="刪除分類">
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </AlertDialogTrigger>
                                        <AlertDialogContent className="rounded-3xl border-none shadow-2xl">
                                            <AlertDialogHeader>
                                                <AlertDialogTitle className="text-xl font-black">確定要刪除「{category.name}」嗎？</AlertDialogTitle>
                                                <AlertDialogDescription className="font-bold text-slate-500">
                                                    此操作將永久刪除此分類及其關聯數據。此動作無法復原。
                                                </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter className="gap-3">
                                                <AlertDialogCancel className="rounded-xl font-bold">取消</AlertDialogCancel>
                                                <AlertDialogAction onClick={() => handleDeleteCategory(category)} className="rounded-xl bg-rose-600 text-white font-black hover:bg-rose-700 shadow-lg px-8">確認刪除</AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                {!isLoading && categoriesWithData.length === 0 && (
                    <div className="text-center py-24 text-slate-400 font-semibold text-sm flex flex-col items-center gap-3">
                        <ImageIcon className="h-10 w-10 opacity-20" />
                        目前尚未建立任何一番賞分類
                    </div>
                )}
            </Card>
        </div>
    );
}
