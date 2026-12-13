import { Link } from 'react-router-dom';
import { Button } from '../components/ui';

export default function NotFound(): JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center py-32">
      <div className="text-6xl">🔍</div>
      <div className="mt-4 text-2xl font-bold text-slate-700">页面不存在</div>
      <div className="mt-1 text-sm text-slate-400">您访问的页面可能已被移除</div>
      <Link to="/" className="mt-6">
        <Button>返回首页</Button>
      </Link>
    </div>
  );
}
