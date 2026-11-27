import ExtranetSegmentView, {
    ExtranetSegmentPageProps,
} from '@/Components/Extranet/ExtranetSegmentView';
import { PageProps } from '@/types';

export default function ExtranetIndex(props: PageProps<ExtranetSegmentPageProps>) {
    return <ExtranetSegmentView {...props} />;
}
