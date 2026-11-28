import { ClassificationView } from "@/components/features/classification/classification-view";
export default function CategoriesPage() {
  return <ClassificationView demo={process.env.DEMO === "1"}/>;
}

export const metadata = { title: 'Categories & tags', description: 'Organize transactions with categories and tags.' };
