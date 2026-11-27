import ExtranetSegmentView, {
    ExtranetSegmentPageProps,
} from '@/Components/Extranet/ExtranetSegmentView';
import { PageProps } from '@/types';

export default function CdExtranet(props: PageProps<ExtranetSegmentPageProps>) {
    return <ExtranetSegmentView {...props} segment="CD" />;
}
