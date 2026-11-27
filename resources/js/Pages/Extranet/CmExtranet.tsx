import ExtranetSegmentView, {
    ExtranetSegmentPageProps,
} from '@/Components/Extranet/ExtranetSegmentView';
import { PageProps } from '@/types';

export default function CmExtranet(props: PageProps<ExtranetSegmentPageProps>) {
    return <ExtranetSegmentView {...props} segment="CM" />;
}
